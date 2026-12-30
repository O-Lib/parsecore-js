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

import {pow, sigmoid} from "../math";

/**
 * Growable per-object difficulty buffer aggregated via a harmonic rank-decay
 * series (matching osu!lazer's harmonic skill aggregation).
 */
export interface HarmonicSeries {
    readonly harmonicScale: number;
    readonly decayExponent: number;
    values: Float64Array;
    count: number;
}

/**
 * Aggregated output of {@link evaluateHarmonic}.
 */
export interface HarmonicResult {
    readonly difficulty: number;
    readonly weightSum: number;
}

/**
 * Allocates a new {@link HarmonicSeries} accumulator.
 *
 * @param harmonicScale - Numerator scale for the harmonic term `harmonicScale / (1 + rank)` (default `1`).
 * @param decayExponent - Power-law exponent applied to `rank` in the denominator (default `0.9`).
 * @param initialCapacity - Initial backing `Float64Array` capacity (default `512`).
 * @returns Empty harmonic series accumulator.
 */
export function createHarmonicSeries(
    harmonicScale = 1,
    decayExponent = 0.9,
    initialCapacity = 512
): HarmonicSeries {
    return {
        harmonicScale,
        decayExponent,
        values: new Float64Array(initialCapacity),
        count: 0
    }
}

/**
 * Appends a single object difficulty value, doubling the backing `Float64Array`
 * capacity when full.
 *
 * @param s - Accumulator to append to.
 * @param value - Per-object difficulty value.
 */
export function pushHarmonicValue(s: HarmonicSeries, value: number): void {
    if (s.count === s.values.length) {
        const grown = new Float64Array(s.values.length << 1)
        grown.set(s.values)

        s.values = grown
    }

    s.values[s.count++] = value
}

/**
 * Evaluates the harmonic-weighted difficulty sum over all positive values in `s`.
 *
 * Positive values are sorted descending by rank `r = 0, 1, ...` and weighted by
 * `(1 + h) / (r^decayExponent + 1 + h)` where `h = harmonicScale / (1 + r)`.
 *
 * @param s - Populated harmonic series accumulator.
 * @param transform - Optional preprocessing pass mapping raw values before filtering and sorting.
 * @returns Weighted `difficulty` sum and total `weightSum`.
 */
export function evaluateHarmonic(
    s: HarmonicSeries,
    transform?: (raw: Float64Array, count: number) => Float64Array
): HarmonicResult {
    const n = s.count
    if (n === 0)
        return {difficulty: 0, weightSum: 0}

    const source = transform ? transform(s.values, n) : s.values
    const positive = new Float64Array(n)
    let posCount = 0

    for (let i = 0; i < n; i++) {
        const v = source[i]
        if (v > 0)
            positive[posCount++] = v
    }

    if (posCount === 0)
        return {difficulty: 0, weightSum: 0}

    // Float64Array.prototype.sort sorts numerically ascending; walk backwards for descending rank.
    const slice = positive.subarray(0, posCount)
    slice.sort()

    let difficulty = 0
    let weightSum = 0
    const scale = s.harmonicScale
    const exp = s.decayExponent

    for (let i = posCount - 1, rank = 0; i >= 0; i--, rank++) {
        const harmonic = scale / (1 + rank)
        const weight = (1 + harmonic) / (pow(rank, exp) + 1 + harmonic)

        weightSum += weight
        difficulty += slice[i] * weight
    }

    return {difficulty, weightSum}
}

/**
 * Estimates the effective number of top-weighted difficult objects relative to
 * the consistent peak difficulty `difficulty / weightSum`.
 *
 * @param s - Populated harmonic series accumulator.
 * @param difficulty - Weighted difficulty sum from {@link evaluateHarmonic}.
 * @param weightSum - Weight sum from {@link evaluateHarmonic}.
 * @returns Effective count of top-difficulty objects.
 */
export function countWeightedHarmonic(s: HarmonicSeries, difficulty: number, weightSum: number): number {
    const n = s.count
    if (n === 0 || weightSum === 0)
        return 0

    const consistentTop = difficulty / weightSum
    if (consistentTop === 0)
        return 0

    const vals = s.values
    let sum = 0

    for (let i = 0; i < n; i++)
        sum += sigmoid(vals[i] / consistentTop, 0.88, 10, 1.1)

    return sum
}

/**
 * Converts a harmonic difficulty rating to osu!'s cubic performance scale
 * (`4 * rating^3`).
 *
 * @param rating - Skill difficulty rating.
 * @returns Performance-scaled value.
 */
export function harmonicToPerformance(rating: number): number {
    return 4 * pow(rating, 3)
}