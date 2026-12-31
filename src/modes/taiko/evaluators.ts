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

import {bellCurve, isNormalFloat, pow, sigmoid, sigmoidExp, smootherstep, unlerp} from "../../core/math";
import {ColourStartFlag, previousMonoOf, type TaikoDifficultySeries} from "./preprocess";
import {TaikoObjectKind} from "./types";

const SQRT8 = Math.sqrt(8);
// Reusable scratch buffers to avoid per-object allocations during hot evaluator loops.
const intervalBuf = new Float64Array(4);
const recentRatioBuf = new Float64Array(64);

/**
 * Evaluates colour-switching difficulty at `index` from its hierarchical colour start flags
 * (mono streak, alternating pattern, and repeating pattern), attenuated by rhythm consistency.
 */
export function evaluateTaikoColour(s: TaikoDifficultySeries, index: number): number {
    const flags = s.colourStartFlags[index];
    let difficulty = 0;

    if (flags !== 0) {
        // Nested sigmoids decay difficulty for short repetition intervals and deep positions
        // within an already-established alternating or repeating colour pattern.
        const repDiff = 2 * (1 - sigmoidExp(Math.E * s.repeatInterval[index] - 2 * Math.E));
        const altDiff = sigmoidExp(Math.E * s.patternIndexInRepeat[index] - 2 * Math.E) * repDiff;

        if ((flags & ColourStartFlag.MonoStreak) !== 0) {
            const monoDiff =
                sigmoidExp(Math.E * s.monoIndexInPattern[index] - 2 * Math.E) * altDiff * 0.5;
            difficulty += monoDiff;
        }

        if ((flags & ColourStartFlag.AltPattern) !== 0)
            difficulty += altDiff;

        if ((flags & ColourStartFlag.RepeatPattern) !== 0)
            difficulty += repDiff;
    }

    return difficulty * consistentRatioPenalty(s, index);
}

/**
 * Evaluates rhythm complexity at `index` when it begins a rhythm group, combining rhythm-group
 * interval difficulty and pattern-group spacing ratio with repetition and gap penalties.
 */
export function evaluateTaikoRhythm(s: TaikoDifficultySeries, index: number): number {
    if (s.kind[index] !== TaikoObjectKind.Hit)
        return 0;

    const rGroup = s.startsRhythmGroup[index];
    const pGroup = s.startsPatternGroup[index];

    if (rGroup < 0)
        return 0;

    const sameRhythm = 10 * evaluateRhythmGroup(s, rGroup);
    const intervalPenalty = repeatedIntervalPenalty(s, rGroup);
    const gapPenalty = rGroup > 0 ? longGapPenalty(s, rGroup - 1) : 1;

    const samePattern = pGroup >= 0 ? 1.15 * ratioDifficulty(s.pGroupIntervalRatio[pGroup]) : 0;

    return Math.max(sameRhythm, samePattern) * intervalPenalty * gapPenalty;
}

/**
 * Evaluates scroll-speed reading difficulty at `index` from effective BPM and note density.
 *
 * Combines a mid-velocity ramp around 420 BPM with a density-attenuated high-velocity ramp
 * around 560+ BPM so dense fast patterns do not double-count speed.
 */
export function evaluateTaikoReading(s: TaikoDifficultySeries, index: number): number {
    const effectiveBpm = Math.max(1, s.effectiveBpm[index]);
    const midVelocityDifficulty = 0.5 * sigmoid(effectiveBpm, 420, 1 / 12);

    const expectedDeltaTime = 21000 / effectiveBpm;
    const objectDensity = expectedDeltaTime / Math.max(1, s.deltaTime[index]);
    const densityPenalty = sigmoid(objectDensity, 0.925, 15);
    const highVelocityDifficulty =
        (1 - 0.33 * densityPenalty) *
        sigmoid(effectiveBpm, 560 + 8 * densityPenalty, (1 + 0.5 * densityPenalty) / 16);

    return midVelocityDifficulty + highVelocityDifficulty;
}

/**
 * Evaluates tapping stamina strain for Hit objects from the speed bonus to the previous
 * reachable same-colour hit (given available fingers) and the object two indices prior.
 */
export function evaluateTaikoStamina(s: TaikoDifficultySeries, index: number): number {
    if (s.kind[index] !== TaikoObjectKind.Hit)
        return 0;

    let strain = 0.5;
    const prevIdx = index - 2;
    if (prevIdx < 0)
        return strain;

    const fingers = availableFingers(s, index);
    const prevMono = previousMonoOf(s, index, fingers - 1);

    if (prevMono >= 0) {
        const curStart = s.startTime[index];
        strain +=
            speedBonus(curStart - s.startTime[prevMono]) +
            0.5 * speedBonus(curStart - s.startTime[prevIdx]);
    }

    return strain;
}

/**
 * Scales down colour difficulty when recent rhythm ratios are consistent or low-variance,
 * matching osu! C# `ColourEvaluator.consistentRatioPenalty`.
 */
function consistentRatioPenalty(s: TaikoDifficultySeries, index: number): number {
    let consistentCount = 0;
    let totalRatio = 0;
    let cur = index;
    let recentLen = 0;
    // Fixed `prev = index - 2` mirrors osu! C# lookback semantics exactly.
    const prev = index - 2;

    for (let i = 0; i < 64; i++) {
        if (cur <= 1)
            break;

        const curRatio = s.rhythmRatio[cur];
        const prevRatio = s.rhythmRatio[prev];

        recentRatioBuf[recentLen++] = curRatio;

        if (Math.abs(1 - curRatio / prevRatio) <= 0.01) {
            consistentCount++;
            totalRatio += curRatio;
            break;
        }

        cur = prev;
    }

    if (consistentCount > 0)
        return 1 - (totalRatio / (consistentCount + 1)) * 0.8;

    if (recentLen <= 1)
        return 1;

    let sum = 0;
    for (let i = 0; i < recentLen; i++)
        sum += recentRatioBuf[i];

    const mean = sum / recentLen;
    let maxDev = 0;
    for (let i = 0; i < recentLen; i++) {
        const dev = Math.abs(recentRatioBuf[i] - mean);
        if (dev > maxDev)
            maxDev = dev;
    }

    return 0.7 + 0.3 * smootherstep(maxDev, 0, 1);
}

/**
 * Scores a single rhythm group from its interval ratio, repetition penalty, and group duration
 * relative to the GREAT hit window.
 */
function evaluateRhythmGroup(s: TaikoDifficultySeries, groupIdx: number): number {
    const hitWindow = s.hitWindowGreat;
    let intervalDiff = ratioDifficulty(s.rGroupIntervalRatio[groupIdx]);
    intervalDiff *= repeatedIntervalPenalty(s, groupIdx);

    const prevInterval = groupIdx > 0 ? s.rGroupInterval[groupIdx - 1] : Number.NaN;
    const count = s.rGroupCount[groupIdx];
    const duration = s.rGroupDuration[groupIdx];

    if (!Number.isNaN(prevInterval) && count > 1) {
        const expectedDuration = prevInterval * count;
        const durationDiff = duration - expectedDuration;

        if (durationDiff > 0)
            intervalDiff *= sigmoid(durationDiff / hitWindow, 0.35, 2);
    }

    intervalDiff *= sigmoid(duration / hitWindow, 0.3, 2);
    return pow(intervalDiff, 0.75);
}

/**
 * Penalizes rhythm difficulty when recent rhythm groups reuse similar intervals or when the
 * group duration exceeds a substantial fraction of the GREAT timing window.
 */
function repeatedIntervalPenalty(s: TaikoDifficultySeries, groupIdx: number): number {
    const longPen = sameIntervalCheck(s, groupIdx, 3);
    const shortPen = s.rGroupCount[groupIdx] < 6 ? sameIntervalCheck(s, groupIdx, 4) : 1;
    const durationPen = Math.max(1 - (s.rGroupDuration[groupIdx] * 2) / s.hitWindowGreat, 0.5);

    return Math.min(longPen, shortPen) * durationPen;
}

/**
 * Inspects the last `requiredCount` rhythm groups with valid intervals and returns `0.8` if any
 * pair of intervals is within 10% of each other, or `1` otherwise.
 */
function sameIntervalCheck(s: TaikoDifficultySeries, startGroup: number, requiredCount: number): number {
    let validCount = 0;

    for (let i = 0; i < requiredCount; i++) {
        const g = startGroup - i;
        if (g < 0)
            break;

        const val = s.rGroupInterval[g];
        if (!Number.isNaN(val))
            intervalBuf[validCount++] = val;
    }

    if (validCount < requiredCount)
        return 1;

    for (let i = 0; i < validCount; i++) {
        for (let j = i + 1; j < validCount; j++) {
            const ratio = intervalBuf[i] / intervalBuf[j];
            if (Math.abs(1 - ratio) <= 0.1)
                return 0.8;
        }
    }

    return 1;
}

/**
 * Attenuates rhythm difficulty when the preceding rhythm group began after a long gap relative to
 * its internal interval, weighted more strongly for short groups.
 */
function longGapPenalty(s: TaikoDifficultySeries, prevGroup: number): number {
    const firstObj = s.rGroupFirstObj[prevGroup];
    const gapInterval = s.deltaTime[firstObj];
    const rawInterval = s.rGroupInterval[prevGroup];
    const rhythmInterval = Number.isNaN(rawInterval) ? gapInterval : rawInterval;
    const rhythmLength = s.rGroupCount[prevGroup];

    const gapRatio = gapInterval / Math.max(rhythmInterval, 1);
    const gapFactor = sigmoid(gapRatio, 1.75, 20);
    const lengthFactor = unlerp(rhythmLength, 8, 2);

    return 1 - 0.75 * gapFactor * lengthFactor;
}

/**
 * Maps a rhythm interval ratio to difficulty: simple integer/harmonic subdivisions score low via
 * the cosine sum, while awkward non-harmonic transitions score higher.
 */
function ratioDifficulty(ratio: number): number {
    const r = isNormalFloat(ratio) ? ratio : 0;
    let diff = 0;

    for (let i = 1; i <= 8; i++)
        diff += -pow(Math.cos(i * Math.PI * r), 4);

    diff += 8 / (1 + r);
    diff += bellCurve(r, 1, 0.5);
    diff -= bellCurve(r, 1, 0.3);

    return Math.max(diff, 0) / SQRT8;
}

/**
 * Estimates available fingers for same-colour tapping: returns `2` when a colour switch lies
 * within 300 ms before or after the current hit, or `8` during sustained single-colour passages.
 */
function availableFingers(s: TaikoDifficultySeries, index: number): number {
    const curStart = s.startTime[index];
    const prevChange = s.prevColourChange[index];
    const nextChange = s.nextColourChange[index];

    if (
        (prevChange >= 0 && curStart - s.startTime[prevChange] < 300) ||
        (nextChange >= 0 && s.startTime[nextChange] - curStart < 300)
    )
        return 2;

    return 8;
}

/** Converts an inter-hit interval in milliseconds into a reciprocal tapping speed bonus. */
function speedBonus(interval: number): number {
    return 20 / Math.max(interval, 1);
}