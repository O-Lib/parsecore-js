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

import {approxEqual, bankersRound} from "../../core/math";
import {TaikoHitType, TaikoObjectKind, type TaikoPreparedMap} from "./types";

const COMMON_RATIOS = [1, 2, 1 / 2, 3, 1 / 3, 3 / 2, 2 / 3, 5 / 4, 4 / 5];
// Tolerance in ms for treating two inter-note intervals as rhythmically equivalent.
const SNAP_TOLERANCE = 5;
const MAX_REPETITION_INTERVAL = 16;

/** Bitmask flags marking difficulty objects that begin a colour-hierarchy group. */
export const ColourStartFlag = {
    /** Starts a run of consecutive same-colour hits. */
    MonoStreak: 1 << 0,
    /** Starts an alternating sequence of equal-length mono streaks. */
    AltPattern: 1 << 1,
    /** Starts a repeating group of coupled alternating patterns. */
    RepeatPattern: 1 << 2
} as const;

/**
 * Preprocessed Structure-of-Arrays difficulty object series for osu!taiko, including clock-scaled
 * timings, mono-colour lookup tables, colour-pattern hierarchy metadata, and rhythm/pattern groups.
 */
export interface TaikoDifficultySeries {
    readonly count: number;
    readonly clockRate: number;
    readonly hitWindowGreat: number;

    readonly kind: Uint8Array;
    readonly hitType: Uint8Array;
    readonly startTime: Float64Array;
    readonly deltaTime: Float64Array;
    readonly effectiveBpm: Float64Array;

    readonly monoIndex: Int32Array;
    readonly noteIndex: Int32Array;
    readonly centreList: Int32Array;
    readonly rimList: Int32Array;
    readonly noteList: Int32Array;

    readonly rhythmRatio: Float64Array;

    readonly monoStreakIndex: Int32Array;
    readonly prevColourChange: Int32Array;
    readonly nextColourChange: Int32Array;
    readonly colourStartFlags: Uint8Array;
    readonly monoIndexInPattern: Int32Array;
    readonly patternIndexInRepeat: Int32Array;
    readonly repeatInterval: Int32Array;

    readonly startsRhythmGroup: Int32Array;
    readonly startsPatternGroup: Int32Array;

    readonly rGroupFirstObj: Int32Array;
    readonly rGroupCount: Int32Array;
    readonly rGroupDuration: Float64Array;
    readonly rGroupInterval: Float64Array;
    readonly rGroupIntervalRatio: Float64Array;

    readonly pGroupIntervalRatio: Float64Array;
}

/**
 * Builds the preprocessed {@link TaikoDifficultySeries} from a prepared taiko beatmap.
 *
 * Mirrors osu! C# `TaikoDifficultyCalculator.CreateDifficultyHitObjects` by starting at the third
 * prepared object (`index 2`) so every difficulty object has two prior objects for delta-time and
 * rhythm-ratio context.
 *
 * @param map - Prepared osu!taiko beatmap buffers.
 * @param clockRate - Effective playback rate multiplier.
 * @param greatWindow - Unscaled half-width GREAT timing window in milliseconds.
 * @returns Preprocessed difficulty series ready for skill evaluation.
 */
export function buildTaikoDifficultySeries(
    map: TaikoPreparedMap,
    clockRate: number,
    greatWindow: number
): TaikoDifficultySeries {
    // Skip the first 2 map objects to match osu! C# difficulty hit object construction.
    const count = Math.max(0, map.count - 2);
    // Full symmetric GREAT hit window width (`+/- greatWindow`), scaled to gameplay time.
    const hitWindowGreat = (2 * greatWindow) / clockRate;

    const kind = new Uint8Array(count);
    const hitType = new Uint8Array(count);
    const startTime = new Float64Array(count);
    const deltaTime = new Float64Array(count);
    const effectiveBpm = new Float64Array(count);
    const monoIndex = new Int32Array(count);
    const noteIndex = new Int32Array(count);
    const rhythmRatio = new Float64Array(count);

    const centreTmp: number[] = [];
    const rimTmp: number[] = [];
    const noteTmp: number[] = [];

    // Stage 1: Populate per-object timings, effective BPM, mono/note indices, and snapped ratios.
    for (let i = 0; i < count; i++) {
        const cur = i + 2;
        const prev = i + 1;

        const k = map.kind[cur];
        const ht = map.hitType[cur];
        kind[i] = k;
        hitType[i] = ht;

        const st = map.startTime[cur] / clockRate;
        const dt = (map.startTime[cur] - map.startTime[prev]) / clockRate;
        startTime[i] = st;
        deltaTime[i] = dt;

        const bpm = 60000 / map.beatLength[cur];
        const sv = map.sliderMultiplier * map.scrollSpeed[cur] * clockRate;
        effectiveBpm[i] = bpm * sv;

        if (k === TaikoObjectKind.Hit) {
            if (ht === TaikoHitType.Centre) {
                monoIndex[i] = centreTmp.length;
                centreTmp.push(i);
            } else {
                monoIndex[i] = rimTmp.length;
                rimTmp.push(i);
            }

            noteIndex[i] = noteTmp.length;
            noteTmp.push(i);
        }

        rhythmRatio[i] = i === 0 ? 1 : snapRhythmRatio(dt / deltaTime[i - 1]);
    }

    const centreList = Int32Array.from(centreTmp);
    const rimList = Int32Array.from(rimTmp);
    const noteList = Int32Array.from(noteTmp);

    // Stage 2: Extract colour streaks, alternating patterns, and repeating pattern intervals.
    const monoStreakIndex = new Int32Array(count);
    const prevColourChange = new Int32Array(count);
    const nextColourChange = new Int32Array(count);
    const colourStartFlags = new Uint8Array(count);
    const monoIndexInPattern = new Int32Array(count);
    const patternIndexInRepeat = new Int32Array(count);
    const repeatInterval = new Int32Array(count);

    prevColourChange.fill(-1);
    nextColourChange.fill(-1);

    preprocessColour(
        count,
        kind,
        hitType,
        noteIndex,
        noteList,
        monoStreakIndex,
        prevColourChange,
        nextColourChange,
        colourStartFlags,
        monoIndexInPattern,
        patternIndexInRepeat,
        repeatInterval
    );

    // Stage 3: Group notes into constant-interval rhythm groups and higher-level pattern groups.
    const startsRhythmGroup = new Int32Array(count);
    const startsPatternGroup = new Int32Array(count);
    startsRhythmGroup.fill(-1);
    startsPatternGroup.fill(-1);

    const rhythm = preprocessRhythm(
        noteList,
        startTime,
        deltaTime,
        startsRhythmGroup,
        startsPatternGroup
    );

    return {
        count,
        clockRate,
        hitWindowGreat,
        kind,
        hitType,
        startTime,
        deltaTime,
        effectiveBpm,
        monoIndex,
        noteIndex,
        centreList,
        rimList,
        noteList,
        rhythmRatio,
        monoStreakIndex,
        prevColourChange,
        nextColourChange,
        colourStartFlags,
        monoIndexInPattern,
        patternIndexInRepeat,
        repeatInterval,
        startsRhythmGroup,
        startsPatternGroup,
        rGroupFirstObj: rhythm.rGroupFirstObj,
        rGroupCount: rhythm.rGroupCount,
        rGroupDuration: rhythm.rGroupDuration,
        rGroupInterval: rhythm.rGroupInterval,
        rGroupIntervalRatio: rhythm.rGroupIntervalRatio,
        pGroupIntervalRatio: rhythm.pGroupIntervalRatio
    };
}

/**
 * Looks up the difficulty-series index of a previous hit with the same drum colour.
 *
 * @param s - Preprocessed difficulty series.
 * @param index - Current difficulty-series object index.
 * @param backwardsIndex - Zero-based offset into earlier same-colour hits (`0` = immediately previous).
 * @returns Difficulty-series index of the target same-colour hit, or `-1` if none exists.
 */
export function previousMonoOf(s: TaikoDifficultySeries, index: number, backwardsIndex: number): number {
    if (s.kind[index] !== TaikoObjectKind.Hit)
        return -1;

    const target = s.monoIndex[index] - (backwardsIndex + 1);
    if (target < 0)
        return -1;

    const list = s.hitType[index] === TaikoHitType.Centre ? s.centreList : s.rimList;
    return target < list.length ? list[target] : -1;
}

/** Snaps a raw consecutive delta-time ratio to the nearest musical ratio in `COMMON_RATIOS`. */
function snapRhythmRatio(actualRatio: number): number {
    let closest = COMMON_RATIOS[0];
    let minDiff = Math.abs(closest - actualRatio);

    for (let i = 1; i < COMMON_RATIOS.length; i++) {
        const diff = Math.abs(COMMON_RATIOS[i] - actualRatio);
        if (diff < minDiff) {
            minDiff = diff;
            closest = COMMON_RATIOS[i];
        }
    }

    return closest;
}

/**
 * Encodes osu!taiko's three-level colour hierarchy—mono streaks, alternating colour patterns, and
 * repeating patterns—into flat per-object arrays matching `TaikoColourDifficultyPreprocessor`.
 */
function preprocessColour(
    count: number,
    kind: Uint8Array,
    hitType: Uint8Array,
    noteIndex: Int32Array,
    noteList: Int32Array,
    monoStreakIndex: Int32Array,
    prevColourChange: Int32Array,
    nextColourChange: Int32Array,
    colourStartFlags: Uint8Array,
    monoIndexInPattern: Int32Array,
    patternIndexInRepeat: Int32Array,
    repeatInterval: Int32Array
): void {
    if (count === 0)
        return;

    // Level 1: Mono streaks — consecutive objects sharing the same hit colour (non-hits use `-1`).
    const streakStart: number[] = [];
    const streakLen: number[] = [];
    const streakHitType: number[] = [];

    for (let i = 0; i < count; i++) {
        const prevNotePos = noteIndex[i] - 1;
        const prevObj = prevNotePos >= 0 ? noteList[prevNotePos] : -1;

        const curType = kind[i] === TaikoObjectKind.Hit ? hitType[i] : -1;
        const prevType = prevObj >= 0 && kind[prevObj] === TaikoObjectKind.Hit ? hitType[prevObj] : -1;

        if (streakStart.length === 0 || prevObj < 0 || curType !== prevType) {
            streakStart.push(i);
            streakLen.push(1);
            streakHitType.push(curType);
            monoStreakIndex[i] = 0;
        } else {
            const sIdx = streakStart.length - 1;
            monoStreakIndex[i] = streakLen[sIdx];
            streakLen[sIdx]++;
        }
    }

    // Level 2: Alternating patterns — adjacent mono streaks that share the same streak length.
    const sCount = streakStart.length;
    const altStart: number[] = [];
    const altLen: number[] = [];

    for (let i = 0; i < sCount; i++) {
        if (altStart.length === 0 || streakLen[i] !== streakLen[i - 1]) {
            altStart.push(i);
            altLen.push(1);
        } else {
            altLen[altLen.length - 1]++;
        }
    }

    // Level 3: Repeating patterns — coupled alternating patterns where `alt[i]` matches `alt[i + 2]`.
    const aCount = altStart.length;
    const repStart: number[] = [];
    const repLen: number[] = [];

    /** Returns whether two alternating patterns match in streak length, count, and starting colour. */
    const isAltRepetition = (a: number, b: number): boolean => {
        const sa = altStart[a];
        const sb = altStart[b];
        return (
            streakLen[sa] === streakLen[sb] &&
            altLen[a] === altLen[b] &&
            streakHitType[sa] === streakHitType[sb]
        );
    };

    for (let i = 0; i < aCount; i++) {
        const start = i;
        let isCoupled = i < aCount - 2 && isAltRepetition(i, i + 2);

        if (!isCoupled) {
            repStart.push(start);
            repLen.push(1);
        } else {
            while (isCoupled) {
                i++;
                isCoupled = i < aCount - 2 && isAltRepetition(i, i + 2);
            }
            // Include the final paired alternating pattern that closed the coupled run.
            i++;
            repStart.push(start);
            repLen.push(i - start + 1);
        }
    }

    // Find how many repeating patterns ago an identical pattern last occurred (up to cap).
    const rCount = repStart.length;
    const repIntervals = new Int32Array(rCount);

    for (let r = 0; r < rCount; r++) {
        if (r === 0) {
            repIntervals[r] = MAX_REPETITION_INTERVAL + 1;
            continue;
        }

        const rStartA = repStart[r];
        const rLenA = repLen[r];
        const cmpLimit = Math.min(rLenA, 2);
        let found = MAX_REPETITION_INTERVAL + 1;

        for (let interval = 1; interval < MAX_REPETITION_INTERVAL; interval++) {
            const other = r - interval;
            if (other < 0)
                break;

            if (repLen[other] !== rLenA)
                continue;

            const rStartB = repStart[other];
            let match = true;
            for (let k = 0; k < cmpLimit; k++) {
                if (streakLen[altStart[rStartA + k]] !== streakLen[altStart[rStartB + k]]) {
                    match = false;
                    break;
                }
            }

            if (match) {
                found = Math.min(interval, MAX_REPETITION_INTERVAL);
                break;
            }
        }

        repIntervals[r] = found;
    }

    // Flatten hierarchy flags, indices, and nearest colour-change boundaries onto each object.
    for (let r = 0; r < rCount; r++) {
        const aBegin = repStart[r];
        const aEnd = aBegin + repLen[r];
        const rInterval = repIntervals[r];

        const firstRepeatObj = streakStart[altStart[aBegin]];
        colourStartFlags[firstRepeatObj] |= ColourStartFlag.RepeatPattern;

        for (let a = aBegin; a < aEnd; a++) {
            const sBegin = altStart[a];
            const sEnd = sBegin + altLen[a];
            const pIdx = a - aBegin;

            const firstAltObj = streakStart[sBegin];
            colourStartFlags[firstAltObj] |= ColourStartFlag.AltPattern;

            for (let s = sBegin; s < sEnd; s++) {
                const oBegin = streakStart[s];
                const oEnd = oBegin + streakLen[s];
                const mIdx = s - sBegin;

                colourStartFlags[oBegin] |= ColourStartFlag.MonoStreak;

                const firstPrevPos = noteIndex[oBegin] - 1;
                const prevChange = firstPrevPos >= 0 ? noteList[firstPrevPos] : -1;

                const lastObj = oEnd - 1;
                const lastNextPos = noteIndex[lastObj] + 1;
                const nextChange = lastNextPos < noteList.length ? noteList[lastNextPos] : -1;

                for (let o = oBegin; o < oEnd; o++) {
                    prevColourChange[o] = prevChange;
                    nextColourChange[o] = nextChange;
                    monoIndexInPattern[o] = mIdx;
                    patternIndexInRepeat[o] = pIdx;
                    repeatInterval[o] = rInterval;
                }
            }
        }
    }
}

interface RhythmPreprocessResult {
    readonly rGroupFirstObj: Int32Array;
    readonly rGroupCount: Int32Array;
    readonly rGroupDuration: Float64Array;
    readonly rGroupInterval: Float64Array;
    readonly rGroupIntervalRatio: Float64Array;
    readonly pGroupIntervalRatio: Float64Array;
}

/**
 * Partitions hit notes into rhythm groups (consistent inter-note intervals) and pattern groups
 * (rhythm groups with consistent start-to-start spacing), computing modal intervals and ratios.
 */
function preprocessRhythm(
    noteList: Int32Array,
    startTime: Float64Array,
    deltaTime: Float64Array,
    startsRhythmGroup: Int32Array,
    startsPatternGroup: Int32Array
): RhythmPreprocessResult {
    const noteCount = noteList.length;
    if (noteCount === 0) {
        return {
            rGroupFirstObj: new Int32Array(0),
            rGroupCount: new Int32Array(0),
            rGroupDuration: new Float64Array(0),
            rGroupInterval: new Float64Array(0),
            rGroupIntervalRatio: new Float64Array(0),
            pGroupIntervalRatio: new Float64Array(0)
        };
    }

    const noteIntervals = new Float64Array(noteCount);
    for (let i = 0; i < noteCount; i++)
        noteIntervals[i] = deltaTime[noteList[i]];

    // Level 1: Group consecutive hits that share nearly equal inter-note intervals.
    const rStarts: number[] = [];
    const rEnds: number[] = [];
    groupRangesByInterval(noteIntervals, rStarts, rEnds);

    const rCount = rStarts.length;
    const rGroupFirstObj = new Int32Array(rCount);
    const rGroupCount = new Int32Array(rCount);
    const rGroupDuration = new Float64Array(rCount);
    const rGroupInterval = new Float64Array(rCount);
    const rGroupIntervalRatio = new Float64Array(rCount);
    const rGroupStartInterval = new Float64Array(rCount);

    for (let g = 0; g < rCount; g++) {
        const gStart = rStarts[g];
        const gEnd = rEnds[g];
        const len = gEnd - gStart;
        const firstObj = noteList[gStart];
        const lastObj = noteList[gEnd - 1];

        rGroupFirstObj[g] = firstObj;
        rGroupCount[g] = len;
        rGroupDuration[g] = startTime[lastObj] - startTime[firstObj];
        startsRhythmGroup[firstObj] = g;

        let interval = Number.NaN;
        if (len > 1) {
            // Bankers rounding matches C# `Math.Round` on the modal cluster median.
            const modalDelta = bankersRound(normalisedSecondDelta(noteIntervals, gStart, gEnd));
            const prevInterval = g > 0 ? rGroupInterval[g - 1] : Number.NaN;
            if (!Number.isNaN(prevInterval) && Math.abs(modalDelta - prevInterval) <= SNAP_TOLERANCE)
                interval = prevInterval;
            else
                interval = modalDelta;
        }

        rGroupInterval[g] = interval;

        const prevInterval = g > 0 ? rGroupInterval[g - 1] : Number.NaN;
        rGroupIntervalRatio[g] =
            !Number.isNaN(prevInterval) && !Number.isNaN(interval) ? interval / prevInterval : 1;

        if (g === 0) {
            rGroupStartInterval[g] = Number.POSITIVE_INFINITY;
        } else {
            const prevStart = startTime[rGroupFirstObj[g - 1]];
            const curStart = startTime[firstObj];
            rGroupStartInterval[g] =
                Math.abs(curStart - prevStart) <= SNAP_TOLERANCE ? 0 : curStart - prevStart;
        }
    }

    // Level 2: Group rhythm groups whose start-to-start spacing remains consistent.
    const pStarts: number[] = [];
    const pEnds: number[] = [];
    groupRangesByInterval(rGroupStartInterval, pStarts, pEnds);

    const pCount = pStarts.length;
    const pGroupInterval = new Float64Array(pCount);
    const pGroupIntervalRatio = new Float64Array(pCount);

    for (let p = 0; p < pCount; p++) {
        const pStart = pStarts[p];
        const pEnd = pEnds[p];
        const firstObj = rGroupFirstObj[pStart];
        startsPatternGroup[firstObj] = p;

        const gi = pEnd - pStart > 1 ? rGroupStartInterval[pStart + 1] : rGroupStartInterval[pStart];
        pGroupInterval[p] = gi;
        pGroupIntervalRatio[p] = p > 0 ? gi / pGroupInterval[p - 1] : 1;
    }

    return {
        rGroupFirstObj,
        rGroupCount,
        rGroupDuration,
        rGroupInterval,
        rGroupIntervalRatio,
        pGroupIntervalRatio
    };
}

/**
 * Splits `intervals` into contiguous `[start, end)` ranges where consecutive values remain within
 * `SNAP_TOLERANCE`, matching osu! C# `IntervalGroupingUtils.GroupByInterval`.
 */
function groupRangesByInterval(intervals: Float64Array, outStarts: number[], outEnds: number[]): void {
    const n = intervals.length;
    let i = 0;

    while (i < n) {
        const start = i;
        i++;

        let endedEarly = false;
        while (i < n - 1) {
            if (!approxEqual(intervals[i], intervals[i + 1], SNAP_TOLERANCE)) {
                // When the interval widens, keep the current element in the closing group so the
                // longer gap belongs to the start of the next group.
                if (intervals[i + 1] > intervals[i] + SNAP_TOLERANCE)
                    i++;

                endedEarly = true;
                break;
            }
            i++;
        }

        // Absorb the final element when it matches the penultimate interval.
        if (
            !endedEarly &&
            n > 2 &&
            i < n &&
            approxEqual(intervals[n - 1], intervals[n - 2], SNAP_TOLERANCE)
        ) {
            i++;
        }

        outStarts.push(start);
        outEnds.push(i);
    }
}

/**
 * Deduplicates and clusters intervals in `[start, end)` within `SNAP_TOLERANCE`, returning the
 * median of the cluster containing the group's second interval (`intervals[start + 1]`).
 */
function normalisedSecondDelta(intervals: Float64Array, start: number, end: number): number {
    const len = end - start;
    const target = intervals[start + 1];

    const sorted = new Float64Array(len);
    for (let i = 0; i < len; i++)
        sorted[i] = intervals[start + i];

    sorted.sort();

    let uCount = 0;
    for (let i = 0; i < len; i++) {
        if (i === 0 || sorted[i] !== sorted[i - 1])
            sorted[uCount++] = sorted[i];
    }

    let cStart = 0;
    for (let i = 0; i < uCount; i++) {
        if (i > cStart && Math.abs(sorted[i] - sorted[cStart]) > SNAP_TOLERANCE) {
            if (target >= sorted[cStart] && target <= sorted[i - 1])
                return clusterMedian(sorted, cStart, i);

            cStart = i;
        }
    }

    return clusterMedian(sorted, cStart, uCount);
}

/** Computes the median of a sorted slice `[start, end)` in `sorted`. */
function clusterMedian(sorted: Float64Array, start: number, end: number): number {
    const len = end - start;
    const mid = start + (len >> 1);
    return (len & 1) === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}