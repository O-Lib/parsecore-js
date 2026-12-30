// MIT License
//
// Copyright (c) 2026-Present O!Lib
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
//

import {
    createStrainSeries,
    pushStrainSample,
    type StrainSeries
} from "../../core/accumulators/strain-series";
import {introsort} from "../../core/introsort";
import {bankersRound, pow, sigmoid, strictlyGreater, toInt32} from "../../core/math";
import type {ManiaPreparedMap} from "./types";

// Exponential decay base per second for per-column (individual) strain.
const INDIVIDUAL_DECAY_BASE = 0.125;
// Exponential decay base per second for combined (overall) strain across all columns.
const OVERALL_DECAY_BASE = 0.3;
// Millisecond release-time midpoint for the overlapping hold-note sigmoid bonus.
const RELEASE_THRESHOLD = 30;
/** Duration of each osu!mania strain aggregation section in milliseconds. */
export const MANIA_SECTION_LENGTH = 400;

/**
 * Precomputed SoA time-delta series for consecutive sorted osu!mania hit objects,
 * scaled by the active playback clock rate.
 */
export interface ManiaStrainSeries {
    readonly count: number;
    readonly totalColumns: number;
    readonly sortedOrder: Int32Array;
    readonly column: Uint8Array;
    readonly startTime: Float64Array;
    readonly endTime: Float64Array;
    readonly deltaTime: Float64Array;
    readonly columnStrainTime: Float64Array;
}

/**
 * Mutable per-column and overall strain accumulator stepped across a {@link ManiaStrainSeries}.
 */
export interface ManiaStrainState {
    readonly series: StrainSeries;
    readonly individualStrains: Float64Array;
    readonly prevHas: Uint8Array;
    readonly prevStart: Float64Array;
    readonly prevEnd: Float64Array;
    highestIndividualStrain: number;
    overallStrain: number;
    currentStrain: number;
}

/**
 * Sorts prepared mania hit objects and builds the clock-rate-adjusted time series required
 * for strain evaluation.
 *
 * Uses C#-compatible `introsort` on banker-rounded integer start times to match osu!'s
 * `ManiaDifficultyCalculator.CreateDifficultyHitObjects` ordering (including unstable tie order),
 * then computes pairwise `deltaTime` and per-column `columnStrainTime` starting from object index 1.
 *
 * @param map - Prepared mania hit objects in SoA layout.
 * @param clockRate - Effective playback speed multiplier (e.g. `1.5` for DT).
 * @returns Precomputed strain series containing `max(0, map.count - 1)` transition entries.
 */
export function buildManiaStrainSeries(
    map: ManiaPreparedMap,
    clockRate: number
): ManiaStrainSeries {
    const n = map.count;
    const totalColumns = map.totalColumns;

    // Sort indices using C# List.Sort (introsort) semantics on rounded integer start times
    // so simultaneous chords preserve exact osu! C# tie-breaking order.
    const order = new Array<number>(n);
    for (let i = 0; i < n; i++)
        order[i] = i;

    introsort(
        order,
        (a, b) => toInt32(bankersRound(map.startTime[a])) - toInt32(bankersRound(map.startTime[b]))
    );

    const sortedOrder = new Int32Array(n);
    for (let i = 0; i < n; i++)
        sortedOrder[i] = order[i];

    // Difficulty hit objects begin at the second sorted object (index 1 -> series index 0).
    const count = Math.max(0, n - 1);
    const column = new Uint8Array(count);
    const startTime = new Float64Array(count);
    const endTime = new Float64Array(count);
    const deltaTime = new Float64Array(count);
    const columnStrainTime = new Float64Array(count);

    // Track the most recent start time seen in each column for per-column exponential decay.
    const hasCol = new Uint8Array(totalColumns);
    const lastColTime = new Float64Array(totalColumns);

    for (let i = 0; i < count; i++) {
        const cur = order[i + 1];
        const prev = order[i];
        const col = map.column[cur];
        const st = map.startTime[cur] / clockRate;
        const et = map.endTime[cur] / clockRate;
        const dt = (map.startTime[cur] - map.startTime[prev]) / clockRate;

        column[i] = col;
        startTime[i] = st;
        endTime[i] = et;
        deltaTime[i] = dt;
        // First hit in a column decays from t = 0 (its own scaled start time).
        columnStrainTime[i] = hasCol[col] !== 0 ? st - lastColTime[col] : st;

        hasCol[col] = 1;
        lastColTime[col] = st;
    }

    return {
        count,
        totalColumns,
        sortedOrder,
        column,
        startTime,
        endTime,
        deltaTime,
        columnStrainTime
    };
}

/**
 * Initializes a fresh {@link ManiaStrainState} with osu! C# default strain values.
 *
 * @param totalColumns - Total number of key columns in the beatmap.
 * @returns Initialized strain state ready for {@link stepManiaStrain}.
 */
export function createManiaStrainState(totalColumns: number): ManiaStrainState {
    return {
        series: createStrainSeries(MANIA_SECTION_LENGTH, 0.9, false),
        individualStrains: new Float64Array(totalColumns),
        prevHas: new Uint8Array(totalColumns),
        prevStart: new Float64Array(totalColumns),
        prevEnd: new Float64Array(totalColumns),
        highestIndividualStrain: 0,
        // osu! C# Strain skill starts with overallStrain = 1.
        overallStrain: 1,
        currentStrain: 0
    };
}

/**
 * Advances the mania strain skill by one object in `series`, updating per-column individual strain,
 * overall strain, hold-note overlap bonuses, and 400 ms section peaks.
 *
 * @param state - Mutable strain accumulator to update in place.
 * @param series - Precomputed mania strain series.
 * @param index - Zero-based index into `series` (`0 <= index < series.count`).
 * @returns Combined strain value (`highestIndividualStrain + overallStrain`) after this object.
 */
export function stepManiaStrain(
    state: ManiaStrainState,
    series: ManiaStrainSeries,
    index: number
): number {
    const prevHighest = state.highestIndividualStrain;
    const prevOverall = state.overallStrain;
    const prevCurrent = state.currentStrain;
    const prevObjStart = index > 0 ? series.startTime[index - 1] : 0;

    const curStart = series.startTime[index];
    const curEnd = series.endTime[index];
    const totalCols = series.totalColumns;
    const prevHas = state.prevHas;
    const prevStarts = state.prevStart;
    const prevEnds = state.prevEnd;

    // Inspect active/previous objects in every column to detect overlapping or nested holds.
    // All timing comparisons use a 1 ms tolerance matching osu! C# Precision.DefinitelyBigger.
    let holdFactor = 1;
    let isOverlapping = false;
    let closestEndTime = Math.abs(curEnd - curStart);

    for (let c = 0; c < totalCols; c++) {
        if (prevHas[c] === 0)
            continue;

        const pStart = prevStarts[c];
        const pEnd = prevEnds[c];

        // Staggered overlap: previous hold is still held at curStart, and curEnd extends past pEnd.
        if (
            strictlyGreater(pEnd, curStart, 1) &&
            strictlyGreater(curEnd, pEnd, 1) &&
            strictlyGreater(curStart, pStart, 1)
        )
            isOverlapping = true;

        // Fully nested inside another column's hold: grants a 1.25x hold multiplier.
        if (strictlyGreater(pEnd, curEnd, 1) && strictlyGreater(curStart, pStart, 1))
            holdFactor = 1.25;

        closestEndTime = Math.min(closestEndTime, Math.abs(curEnd - pEnd));
    }

    // Sigmoid bonus rewards staggered hold releases separated by more than RELEASE_THRESHOLD (30 ms).
    const indAdd = 2 * holdFactor;
    const holdAddition = isOverlapping ? sigmoid(closestEndTime, RELEASE_THRESHOLD, 0.27) : 0;
    const overallAdd = (1 + holdAddition) * holdFactor;

    const col = series.column[index];
    const dt = series.deltaTime[index];
    const colDt = series.columnStrainTime[index];

    // Decay this column's individual strain over time since the previous note in the same column.
    const nextColStrain =
        state.individualStrains[col] * pow(INDIVIDUAL_DECAY_BASE, colDt / 1000) + indAdd;
    state.individualStrains[col] = nextColStrain;

    // Within a simultaneous chord (dt <= 1 ms), retain the highest individual strain seen so far.
    const nextHighest = dt <= 1 ? Math.max(prevHighest, nextColStrain) : nextColStrain;
    const nextOverall = prevOverall * pow(OVERALL_DECAY_BASE, dt / 1000) + overallAdd;
    // Matches osu! C# Strain.StrainValueOf delta-accumulation formulation.
    const nextStrain = prevCurrent + (nextHighest + nextOverall - prevCurrent);

    state.highestIndividualStrain = nextHighest;
    state.overallStrain = nextOverall;
    state.currentStrain = nextStrain;

    // Record into 400 ms sections; empty sections decay both individual and overall components independently.
    pushStrainSample(state.series, index, curStart, nextStrain, (sectionEnd) => {
        const elapsed = sectionEnd - prevObjStart;
        return (
            prevHighest * pow(INDIVIDUAL_DECAY_BASE, elapsed / 1000) +
            prevOverall * pow(OVERALL_DECAY_BASE, elapsed / 1000)
        );
    });

    // Update per-column last-object tracking after evaluating overlaps for this object.
    prevHas[col] = 1;
    prevStarts[col] = curStart;
    prevEnds[col] = curEnd;

    return nextStrain;
}
