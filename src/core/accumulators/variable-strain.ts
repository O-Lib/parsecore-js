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

import {bankersRound, sigmoid} from "../math";

/**
 * Variable-length strain section accumulator using parallel SoA `Float64Array`
 * buffers.
 *
 * Unlike fixed-bucket {@link StrainSeries}, a new higher strain splits the
 * active section early, while lower candidate peaks are buffered in a monotonic
 * decreasing deque (`qValues` / `qTimes`) so the next highest peak takes over
 * as soon as the current section expires. Finalized peaks (`peakValues` /
 * `peakLengths`) are kept sorted descending and pruned once their cumulative
 * duration exceeds `maxStoredDuration`.
 */
export interface VariableStrainSeries {
    readonly decayWeight: number;
    readonly maxSectionLength: number;
    readonly maxStoredDuration: number;

    peakValues: Float64Array;
    peakLengths: Float64Array;
    peakCount: number;
    totalLength: number;

    qValues: Float64Array;
    qTimes: Float64Array;
    qHead: number;
    qTail: number;

    objectStrains: Float64Array;
    objectCount: number;

    currentBegin: number;
    currentEnd: number;
    currentPeak: number;
    hasStarted: boolean;
}

/**
 * Creates a new {@link VariableStrainSeries} accumulator.
 *
 * @param decayWeight - Geometric decay weight per `maxSectionLength` unit (default `0.9`).
 * @param maxSectionLength - Maximum duration of a single section in milliseconds (default `400`).
 * @param initialCapacity - Initial capacity for peak storage arrays (default `256`).
 * @returns Empty variable-length strain accumulator.
 */
export function createVariableStrainSeries(
    decayWeight = 0.9,
    maxSectionLength = 400,
    initialCapacity = 256
): VariableStrainSeries {
    // Discard tail peaks beyond ~11 / (1 - decayWeight) section lengths where weight is negligible.
    const maxStoredLength = 11 / (1 - decayWeight);
    return {
        decayWeight,
        maxSectionLength,
        maxStoredDuration: maxStoredLength * maxSectionLength,
        peakValues: new Float64Array(initialCapacity),
        peakLengths: new Float64Array(initialCapacity),
        peakCount: 0,
        totalLength: 0,
        qValues: new Float64Array(64),
        qTimes: new Float64Array(64),
        qHead: 0,
        qTail: 0,
        objectStrains: new Float64Array(initialCapacity * 2),
        objectCount: 0,
        currentBegin: 0,
        currentEnd: 0,
        currentPeak: 0,
        hasStarted: false
    };
}

/**
 * Processes a hit object's strain sample, advancing expired sections via the
 * monotonic candidate deque and splitting the active section whenever `strain`
 * exceeds `currentPeak`.
 *
 * @param s - Mutable variable strain accumulator.
 * @param index - Zero-based object index (`0` starts the first section).
 * @param startTime - Object start time in milliseconds (clock-rate adjusted).
 * @param strain - Evaluated strain value for the current object.
 * @param initialStrainAt - Callback returning decayed initial strain at a new section start time.
 */
export function pushVariableStrain(
    s: VariableStrainSeries,
    index: number,
    startTime: number,
    strain: number,
    initialStrainAt: (sectionBeginTime: number) => number
): void {
    if (index === 0) {
        s.hasStarted = true;
        s.currentBegin = startTime;
        s.currentEnd = startTime + s.maxSectionLength;
        s.currentPeak = strain;
        appendObjectStrain(s, strain);
        return;
    }

    // Flush expired sections, promoting buffered candidate peaks before falling back to decayed strain.
    while (startTime > s.currentEnd) {
        insertPeak(s, s.currentPeak, s.currentEnd - s.currentBegin);
        s.currentBegin = s.currentEnd;

        if (s.qHead < s.qTail) {
            const qVal = s.qValues[s.qHead];
            const qTime = s.qTimes[s.qHead];

            s.qHead++;
            if (s.qHead === s.qTail) {
                s.qHead = 0;
                s.qTail = 0;
            }

            s.currentEnd = qTime + s.maxSectionLength;
            const init = initialStrainAt(s.currentBegin);
            s.currentPeak = Math.max(init, qVal);
        } else {
            s.currentEnd = s.currentBegin + s.maxSectionLength;
            s.currentPeak = initialStrainAt(s.currentBegin);
        }
    }

    if (strain > s.currentPeak) {
        // A higher peak supersedes all queued candidates and truncates the active section early.
        s.qHead = 0;
        s.qTail = 0;
        insertPeak(s, s.currentPeak, startTime - s.currentBegin);
        s.currentBegin = startTime;
        s.currentEnd = startTime + s.maxSectionLength;
        s.currentPeak = strain;
    } else {
        // Maintain monotonic descending order in the candidate deque.
        while (s.qTail > s.qHead && s.qValues[s.qTail - 1] < strain) {
            s.qTail--;
        }
        pushQueue(s, strain, startTime);
    }

    appendObjectStrain(s, strain);
}

/**
 * Visits all stored section peaks merged with the active in-progress peak in
 * descending order of strain value, without mutating the accumulator.
 *
 * @param s - Populated variable strain accumulator.
 * @param visit - Callback invoked for each `(value, sectionLength)` pair in descending order.
 */
export function visitVariablePeaks(
    s: VariableStrainSeries,
    visit: (value: number, sectionLength: number) => void
): void {
    if (!s.hasStarted)
        return;

    const activeVal = s.currentPeak;
    const activeLen = bankersRound(s.currentEnd - s.currentBegin);
    const vals = s.peakValues;
    const lens = s.peakLengths;
    const n = s.peakCount;

    let emittedActive = false;

    for (let i = 0; i < n; i++) {
        if (!emittedActive && activeVal > vals[i]) {
            visit(activeVal, activeLen);
            emittedActive = true;
        }
        visit(vals[i], lens[i]);
    }

    if (!emittedActive)
        visit(activeVal, activeLen);
}

/**
 * Estimates the effective number of top-weighted difficult objects relative to
 * the consistent top strain `difficultyValue * (1 - decayWeight)`.
 *
 * @param s - Populated variable strain accumulator.
 * @param difficultyValue - Aggregated strain difficulty value.
 * @returns Effective count of top-difficulty objects.
 */
export function countTopVariableStrains(s: VariableStrainSeries, difficultyValue: number): number {
    const n = s.objectCount;
    if (n === 0)
        return 0;

    const consistentTop = difficultyValue * (1 - s.decayWeight);
    if (consistentTop === 0)
        return n;

    const vals = s.objectStrains;
    let sum = 0;

    for (let i = 0; i < n; i++)
        sum += sigmoid(vals[i] / consistentTop, 0.88, 10, 1.1);

    return sum;
}

/**
 * Inserts a finalized peak into the descending-sorted parallel arrays
 * (`peakValues` / `peakLengths`) and evicts lowest-value tail peaks while
 * `totalLength` exceeds `maxStoredDuration`.
 */
function insertPeak(s: VariableStrainSeries, value: number, rawLength: number): void {
    // Round stored section length with banker's rounding to match C# Math.Round parity.
    const sectionLength = bankersRound(rawLength);
    const n = s.peakCount;

    if (n === s.peakValues.length) {
        const nextCap = n << 1;
        const nextVals = new Float64Array(nextCap);
        const nextLens = new Float64Array(nextCap);

        nextVals.set(s.peakValues);
        nextLens.set(s.peakLengths);
        s.peakValues = nextVals;
        s.peakLengths = nextLens;
    }

    const vals = s.peakValues;
    const lens = s.peakLengths;

    // Binary search for the insertion index preserving descending order (stable for ties).
    let lo = 0;
    let hi = n;
    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (vals[mid] >= value)
            lo = mid + 1;
        else
            hi = mid;
    }

    if (lo < n) {
        vals.copyWithin(lo + 1, lo, n);
        lens.copyWithin(lo + 1, lo, n);
    }

    vals[lo] = value;
    lens[lo] = sectionLength;
    s.peakCount = n + 1;
    s.totalLength += rawLength;

    while (s.totalLength > s.maxStoredDuration && s.peakCount > 0) {
        s.peakCount--;
        s.totalLength -= lens[s.peakCount];
    }
}

/**
 * Appends a `(value, time)` candidate to the monotonic deque, compacting the
 * buffer in place when at least half is reclaimed or doubling capacity otherwise.
 */
function pushQueue(s: VariableStrainSeries, value: number, time: number): void {
    if (s.qTail === s.qValues.length) {
        const activeCount = s.qTail - s.qHead;

        if (s.qHead > 0 && activeCount * 2 <= s.qValues.length) {
            s.qValues.copyWithin(0, s.qHead, s.qTail);
            s.qTimes.copyWithin(0, s.qHead, s.qTail);
            s.qHead = 0;
            s.qTail = activeCount;
        } else {
            const nextCap = s.qValues.length << 1;
            const nextVals = new Float64Array(nextCap);
            const nextTimes = new Float64Array(nextCap);

            nextVals.set(s.qValues.subarray(s.qHead, s.qTail), 0);
            nextTimes.set(s.qTimes.subarray(s.qHead, s.qTail), 0);
            s.qValues = nextVals;
            s.qTimes = nextTimes;
            s.qHead = 0;
            s.qTail = activeCount;
        }
    }

    s.qValues[s.qTail] = value;
    s.qTimes[s.qTail] = time;
    s.qTail++;
}

/**
 * Appends a per-object strain sample to `s.objectStrains`, doubling capacity when full.
 */
function appendObjectStrain(s: VariableStrainSeries, value: number): void {
    if (s.objectCount === s.objectStrains.length) {
        const grown = new Float64Array(s.objectStrains.length << 1);
        grown.set(s.objectStrains);

        s.objectStrains = grown;
    }

    s.objectStrains[s.objectCount++] = value;
}