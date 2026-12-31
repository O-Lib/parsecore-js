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

import {sigmoid} from "../math";

/**
 * Fixed-window strain peak accumulator mirroring osu!lazer's `StrainSkill`.
 *
 * Partitions beatmap time into fixed `sectionLength` (ms) buckets, tracks the
 * maximum strain per bucket, and optionally retains per-object strains for
 * top-weighted object counts.
 */
export interface StrainSeries {
    readonly sectionLength: number;
    readonly decayWeight: number;
    readonly trackObjects: boolean;
    peaks: Float64Array;
    peakCount: number;
    objectStrains: Float64Array;
    objectCount: number;
    currentPeak: number;
    currentSectionEnd: number;
}

/**
 * Creates a new fixed-window {@link StrainSeries} accumulator.
 *
 * @param sectionLength - Duration of each strain section in milliseconds (default `400`).
 * @param decayWeight - Geometric weight decay applied to sorted section peaks (default `0.9`).
 * @param trackObjects - Whether to store per-object strains for {@link countWeightStrains} (default `true`).
 * @param initialCapacity - Initial capacity for the peak buffer (default `256`).
 * @returns Empty strain accumulator.
 */
export function createStrainSeries(
    sectionLength = 400,
    decayWeight = 0.9,
    trackObjects = true,
    initialCapacity = 256
): StrainSeries {
    return {
        sectionLength,
        decayWeight,
        trackObjects,
        peaks: new Float64Array(initialCapacity),
        peakCount: 0,
        objectStrains: trackObjects ? new Float64Array(initialCapacity * 2) : new Float64Array(0),
        objectCount: 0,
        currentPeak: 0,
        currentSectionEnd: 0
    };
}

/**
 * Processes a single hit object's strain sample, finalizing any elapsed strain
 * sections before updating the active section peak.
 *
 * @param s - Mutable strain accumulator.
 * @param index - Zero-based index of the current object (`0` initializes section alignment).
 * @param startTime - Object start time in milliseconds (clock-rate adjusted).
 * @param strain - Evaluated strain value for the current object.
 * @param initialStrainAt - Callback returning decayed initial strain at a new section boundary.
 */
export function pushStrainSample(
    s: StrainSeries,
    index: number,
    startTime: number,
    strain: number,
    initialStrainAt: (sectionEndTime: number) => number
): void {
    // Align the first section end to a multiple of sectionLength, matching StrainSkill.Process.
    if (index === 0)
        s.currentSectionEnd = Math.ceil(startTime / s.sectionLength) * s.sectionLength

    // Advance across all elapsed sections (carrying decayed strain across empty gaps).
    while (startTime > s.currentSectionEnd) {
        appendPeak(s, s.currentPeak)
        s.currentPeak = initialStrainAt(s.currentSectionEnd)
        s.currentSectionEnd += s.sectionLength
    }

    if (strain > s.currentPeak)
        s.currentPeak = strain
    if (s.trackObjects)
        appendObjectStrain(s, strain)
}

/**
 * Aggregates all positive section peaks (including the in-progress peak) in
 * descending order using geometric weights `decayWeight^rank`, matching
 * osu!lazer's `StrainSkill.DifficultyValue()`.
 *
 * @param s - Populated strain accumulator.
 * @returns Combined strain difficulty value.
 */
export function computeStrainDifficulty(s: StrainSeries): number {
    const total = s.peakCount + 1
    const positive = new Float64Array(total)
    let posCount = 0

    for (let i = 0; i < s.peakCount; i++) {
        const v = s.peaks[i]
        if (v > 0)
            positive[posCount++] = v
    }

    if (s.currentPeak > 0)
        positive[posCount++] = s.currentPeak

    if (posCount === 0)
        return 0

    // Sort ascending and accumulate from the end for descending peak order.
    const slice = positive.subarray(0, posCount)
    slice.sort()

    let difficulty = 0
    let weight = 1
    const decay = s.decayWeight

    for (let i = posCount - 1; i >= 0; i--) {
        difficulty += slice[i] * weight
        weight *= decay
    }

    return difficulty
}

/**
 * Estimates the effective number of top-weighted difficult objects relative to
 * the consistent top strain `difficultyValue * (1 - decayWeight)`, matching
 * `OsuStrainSkill.CountTopWeightedStrains`.
 *
 * @param s - Populated strain accumulator with `trackObjects === true`.
 * @param difficultyValue - Aggregated difficulty from {@link computeStrainDifficulty}.
 * @returns Effective count of top-difficulty objects.
 */
export function countWeightStrains(s: StrainSeries, difficultyValue: number): number {
    const n = s.objectCount
    if (n === 0)
        return 0

    const consistentTop = difficultyValue * (1 - s.decayWeight)
    if (consistentTop === 0)
        return n

    const vals = s.objectStrains
    let sum = 0

    for (let i = 0; i < n; i++)
        sum += sigmoid(vals[i] / consistentTop, 0.88, 10, 1.1)

    return sum
}

/**
 * Copies all finalized section peaks plus the active `currentPeak` into a
 * fresh tightly sized `Float64Array`.
 *
 * @param s - Strain accumulator to snapshot.
 * @returns Contiguous array of section peak strains in chronological order.
 */
export function snapshotStrainPeaks(s: StrainSeries): Float64Array {
    const out = new Float64Array(s.peakCount + 1)
    out.set(s.peaks.subarray(0, s.peakCount), 0)
    out[s.peakCount] = s.currentPeak

    return out
}

/**
 * Appends a finalized section peak to `s.peaks`, doubling capacity when full.
 */
function appendPeak(s: StrainSeries, value: number): void {
    if (s.peakCount === s.peaks.length) {
        const grown = new Float64Array(s.peaks.length << 1)
        grown.set(s.peaks)

        s.peaks = grown
    }

    s.peaks[s.peakCount++] = value
}

/**
 * Appends a per-object strain sample to `s.objectStrains`, doubling capacity when full.
 */
function appendObjectStrain(s: StrainSeries, value: number): void {
    if (s.objectCount === s.objectStrains.length) {
        const grown = new Float64Array(s.objectStrains.length << 1)
        grown.set(s.objectStrains)

        s.objectStrains = grown
    }

    s.objectStrains[s.objectCount++] = value
}