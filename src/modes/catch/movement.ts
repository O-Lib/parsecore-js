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
import {clamp, pow} from "../../core/math";
import type {CatchPreparedMap} from "./types";

// Normalized catcher geometry and movement skill constants matching osu! C# CatchDifficultyHitObject / Movement.
const NORMALIZED_HALF_CATCHER_WIDTH = 41;
const ABSOLUTE_PLAYER_POSITIONING_ERROR = 16;
// Allowable catcher offset from fruit center after accounting for human positioning error (41 - 16 = 25).
const POSITION_MARGIN = NORMALIZED_HALF_CATCHER_WIDTH - ABSOLUTE_PLAYER_POSITIONING_ERROR;
const DIRECTION_CHANGE_BONUS = 21;

/**
 * Precomputed per-transition SoA buffers describing normalized catcher movement between
 * consecutive palpable hit objects (`count = max(0, map.count - 1)`).
 */
export interface CatchMovementSeries {
    readonly count: number;
    readonly clockRate: number;
    readonly startTime: Float64Array;
    readonly deltaTime: Float64Array;
    readonly strainTime: Float64Array;
    readonly distanceMoved: Float32Array;
    readonly exactDistanceMoved: Float32Array;
    readonly lastHyperDash: Uint8Array;
    readonly lastDistToHyperDash: Float32Array;
}

/** Running osu!catch movement strain accumulator state. */
export interface CatchMovementState {
    readonly series: StrainSeries;
    currentStrain: number;
}

/**
 * Constructs the normalized movement transition series for a processed osu!catch map by simulating
 * minimal catcher displacement within the allowed positioning margin across consecutive objects.
 *
 * @param map - Processed osu!catch beatmap from {@link processCatchStage}.
 * @param clockRate - Playback speed multiplier (e.g., `1.5` for DT, `0.75` for HT).
 * @returns Per-transition SoA series for incremental or full movement strain evaluation.
 */
export function buildCatchMovementSeries(
    map: CatchPreparedMap,
    clockRate: number
): CatchMovementSeries {
    const count = Math.max(0, map.count - 1);
    const startTime = new Float64Array(count);
    const deltaTime = new Float64Array(count);
    const strainTime = new Float64Array(count);
    const distanceMoved = new Float32Array(count);
    const exactDistanceMoved = new Float32Array(count);
    const lastHyperDash = new Uint8Array(count);
    const lastDistToHyperDash = new Float32Array(count);

    // Scale horizontal coordinates so the catcher half-width is always 41 units regardless of CS.
    const scalingFactor = Math.fround(NORMALIZED_HALF_CATCHER_WIDTH / map.halfCatcherWidth);
    let prevPlayerPos = 0;

    for (let i = 0; i < count; i++) {
        const cur = i + 1;
        const prev = i;

        const st = map.startTime[cur] / clockRate;
        const dt = (map.startTime[cur] - map.startTime[prev]) / clockRate;
        startTime[i] = st;
        deltaTime[i] = dt;
        // Clamp minimum strain interval to 40ms to prevent near-simultaneous objects from exploding strain.
        strainTime[i] = Math.max(40, dt);

        const normPos = Math.fround(map.effectiveX[cur] * scalingFactor);
        const lastNormPos = Math.fround(map.effectiveX[prev] * scalingFactor);
        const lastPlayerPos = i === 0 ? lastNormPos : prevPlayerPos;

        // Move the simulated catcher only as far as necessary to bring the fruit within POSITION_MARGIN.
        let playerPos = clamp(
            lastPlayerPos,
            Math.fround(normPos - POSITION_MARGIN),
            Math.fround(normPos + POSITION_MARGIN)
        );

        distanceMoved[i] = Math.fround(playerPos - lastPlayerPos);
        exactDistanceMoved[i] = Math.fround(normPos - lastPlayerPos);

        const prevHyper = map.hyperDash[prev];
        // A hyperdash automatically guides the catcher to the exact center of the target fruit.
        if (prevHyper !== 0)
            playerPos = normPos;

        prevPlayerPos = playerPos;
        lastHyperDash[i] = prevHyper;
        lastDistToHyperDash[i] = map.distanceToHyperDash[prev];
    }

    return {
        count,
        clockRate,
        startTime,
        deltaTime,
        strainTime,
        distanceMoved,
        exactDistanceMoved,
        lastHyperDash,
        lastDistToHyperDash
    };
}

/**
 * Initializes a fresh osu!catch movement strain state (`750` ms sections, `0.94` peak decay weight).
 */
export function createCatchMovementState(): CatchMovementState {
    return {
        series: createStrainSeries(750, 0.94, false),
        currentStrain: 0
    };
}

/**
 * Advances the movement strain accumulator by one transition, decaying prior strain by
 * `0.2^(deltaTime / 1000)`, adding the evaluated transition strain, and recording section peaks.
 *
 * @param state - Mutable movement strain state updated in place.
 * @param series - Precomputed movement transition series.
 * @param index - Zero-based transition index (`0 <= index < series.count`).
 * @returns Updated instantaneous movement strain after processing `index`.
 */
export function stepCatchMovement(
    state: CatchMovementState,
    series: CatchMovementSeries,
    index: number
): number {
    const prevStrain = state.currentStrain;
    const prevStart = index > 0 ? series.startTime[index - 1] : 0;

    const value = evaluateCatchMovement(series, index);
    const nextStrain = prevStrain * pow(0.2, series.deltaTime[index] / 1000) + value;
    state.currentStrain = nextStrain;

    pushStrainSample(
        state.series,
        index,
        series.startTime[index],
        nextStrain,
        (sectionEnd) => prevStrain * pow(0.2, (sectionEnd - prevStart) / 1000)
    );

    return nextStrain;
}

/**
 * Evaluates raw movement strain added at transition `index`, matching osu! C# `Movement.StrainValueOf`.
 * Combines base displacement cost, direction-change bonus, small-movement overhead, linear-spacing
 * stream dampening, edge-dash bonus, and alternating buzz-slider suppression.
 */
function evaluateCatchMovement(s: CatchMovementSeries, index: number): number {
    const clockRate = s.clockRate;
    const curStrainTime = s.strainTime[index];
    // Additive reaction/settling time offset in ms, matching osu! C# weightedStrainTime.
    const weightedStrainTime = curStrainTime + 13 + 3 / clockRate;
    const sqrtStrain = Math.sqrt(weightedStrainTime);

    const curDist = s.distanceMoved[index];
    const absCurDist = Math.abs(curDist);

    // 1. Base movement distance contribution.
    let distAdd = pow(absCurDist, 1.3) / 510;

    // 2. Direction-change bonus and small-movement overhead when the catcher actually moves.
    if (absCurDist > 0.1) {
        if (index >= 1) {
            const prevDist = s.distanceMoved[index - 1];
            const absPrevDist = Math.abs(prevDist);

            if (absPrevDist > 0.1 && Math.sign(curDist) !== Math.sign(prevDist)) {
                const bonusFactor = Math.fround(Math.min(50, absCurDist) / 50);
                const antiFlowFactor = Math.max(
                    Math.fround(Math.min(70, absPrevDist) / 70),
                    0.38
                );

                distAdd +=
                    (DIRECTION_CHANGE_BONUS / Math.sqrt(s.strainTime[index - 1] + 16)) *
                    bonusFactor *
                    antiFlowFactor *
                    Math.max(1 - pow(weightedStrainTime / 1000, 3), 0);
            }
        }

        // Overhead for initiating/adjusting movement, capped at one full normalized catcher width.
        distAdd +=
            (12.5 * Math.min(absCurDist, NORMALIZED_HALF_CATCHER_WIDTH * 2)) /
            (NORMALIZED_HALF_CATCHER_WIDTH * 6) /
            sqrtStrain;
    }

    // 3. Linear-spacing dampening: consecutive same-direction movements at constant speed (within 5%)
    //    are easier to read/hold, so decay strain by 0.7 per matching predecessor (up to 10 back).
    let linearSpacingCount = 0;
    const limit = Math.min(index, 10);
    const curSign = Math.sign(curDist);

    for (let i = 0; i < limit; i++) {
        const prevIdx = index - 1 - i;
        const prevDist = s.distanceMoved[prevIdx];

        if (curSign !== Math.sign(prevDist) || curDist === 0 || prevDist === 0)
            break;

        const curSpacing = Math.abs(curDist / curStrainTime);
        const prevSpacing = Math.abs(prevDist / s.strainTime[prevIdx]);
        const relDiff = Math.abs(curSpacing / prevSpacing - 1);

        if (relDiff > 0.05)
            break;

        linearSpacingCount++;
    }

    distAdd *= pow(0.7, linearSpacingCount);

    // 4. Edge-dash bonus: near-hyperdash jumps (<= 20 osu!px slack without triggering an actual hyperdash)
    //    demand precise manual dashing and receive up to a 5.7x bonus scaled by interval length.
    const lastDistHyper = s.lastDistToHyperDash[index];
    if (lastDistHyper <= 20) {
        const edgeDashBonus = s.lastHyperDash[index] === 0 ? 5.7 : 0;

        distAdd *=
            1 +
            edgeDashBonus *
            Math.fround(Math.fround(20 - lastDistHyper) / 20) *
            pow(Math.min(curStrainTime * clockRate, 265) / 265, 1.5);
    }

    // 5. Buzz-slider suppression: zero out strain for tight equal-interval back-and-forth oscillations
    //    whose exact span fits inside a single normalized catcher width (<= 82 units).
    if (
        index >= 2 &&
        Math.abs(s.exactDistanceMoved[index]) <= NORMALIZED_HALF_CATCHER_WIDTH * 2 &&
        s.exactDistanceMoved[index] === -s.exactDistanceMoved[index - 1] &&
        s.exactDistanceMoved[index - 1] === -s.exactDistanceMoved[index - 2] &&
        curStrainTime === s.strainTime[index - 1] &&
        s.strainTime[index - 1] === s.strainTime[index - 2]
    )
        distAdd = 0;

    return distAdd / weightedStrainTime;
}