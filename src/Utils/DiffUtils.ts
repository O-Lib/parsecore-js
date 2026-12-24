//MIT License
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

import {clamp} from "./MathUtils";

/**
 * Square root of 2 matching the exact last-bit rounding used by osu!'s difficulty calculations
 * (`1.4142135623730950`, intentionally differing from `Math.SQRT2`).
 */
// biome-ignore lint/suspicious/noApproximativeNumericConstant: <Math.SQRT2 !== DiffUtils.SQRT2>
export const SQRT2 = 1.4142135623730950;

/**
 * Converts a tempo in beats per minute to the duration of a subdivided beat in milliseconds.
 *
 * @param bpm - Tempo in beats per minute.
 * @param delimiter - Beat subdivision divisor (defaults to `4`, i.e. a 1/4 beat).
 */
export function BPMToMilliseconds(bpm: number, delimiter = 4): number {
    return 60000 / delimiter / bpm;
}

/**
 * Converts a subdivided beat interval in milliseconds to beats per minute.
 *
 * @param ms - Interval duration in milliseconds.
 * @param delimiter - Beat subdivision divisor (defaults to `4`, i.e. a 1/4 beat).
 */
export function millisecondsToBPM(ms: number, delimiter = 4): number {
    return 60000 / (ms * delimiter);
}

/**
 * Evaluates a logistic sigmoid curve `maxValue / (1 + exp(multiplier * (midPointOffset - x)))`.
 *
 * @param x - Input value along the curve.
 * @param midPointOffset - Input value at which the curve reaches half of `maxValue`.
 * @param multiplier - Steepness factor scaling the distance from `midPointOffset`.
 * @param maxValue - Upper asymptote of the curve (defaults to `1`).
 */
export function logistic(x: number, midPointOffset: number, multiplier: number, maxValue?: number): number
/**
 * Evaluates a simplified logistic function `maxValue / (1 + exp(exponent))`.
 *
 * @param exponent - Precomputed exponent passed directly to `Math.exp`.
 * @param maxValue - Upper asymptote of the curve (defaults to `1`).
 */
export function logistic(exponent: number, maxValue?: number): number
export function logistic(a: number, b?: number, c?: number, d?: number): number {
    if (c === undefined && d === undefined) {
        const maxValue = b ?? 1;
        return maxValue / (1 + Math.exp(a));
    }

    const midPointOffset = b;
    const multiplier = c;
    const maxValue = d ?? 1;

    if (midPointOffset === undefined || multiplier === undefined)
        throw new Error(`You must provide a value, midPointsOffset: ${midPointOffset}, multiplier: ${multiplier}`);

    return maxValue / (1 + Math.exp(multiplier * (midPointOffset - a)));
}

/**
 * Raises `x` to `exponent`, using explicit repeated multiplication for integer exponents `0` through `5`
 * to avoid `Math.pow` overhead and rounding differences.
 */
export function pow(x: number, exponent: number): number {
    switch (exponent) {
        case 0:
            return 1;

        case 1:
            return x;

        case 2:
            return x * x;

        case 3:
            return x * x * x;

        case 4:
            return x * x * x * x;

        case 5:
            return x * x * x * x * x;

        default:
            return x ** exponent;
    }
}

/**
 * Computes the `p`-norm `(sum(x^p))^(1/p)` across `values`.
 *
 * @param p - Norm order.
 * @param values - Non-negative components to combine.
 */
export function norm(p: number, ...values: number[]): number {
    let sum = 0;
    for (const x of values)
        sum += pow(x, p);

    return pow(sum, 1 / p);
}

/**
 * Evaluates an exponential bell curve centered at `mean` with decay scaled by `Math.E / width^2`.
 *
 * @param x - Input value.
 * @param mean - Center point where the curve peaks at `multiplier`.
 * @param width - Spread parameter controlling how quickly the curve falls off.
 * @param multiplier - Peak amplitude (defaults to `1`).
 */
export function bellCurve(x: number, mean: number, width: number, multiplier = 1): number {
    return multiplier * Math.exp(Math.E * -(pow(x - mean, 2) / pow(width, 2)));
}

/**
 * Evaluates a symmetric cubic smoothstep bell curve over `[0, 1]`,
 * peaking at `1` when `x = 0.5` and tapering to `0` at `x <= 0` or `x >= 1`.
 */
export function smoothstepBellCurve(x: number): number {
    x = 0.5 - Math.abs(x - 0.5);
    x = clamp(x * 2, 0, 1);

    return x * x * (3 - 2 * x);
}

/** Returns the normalized progress of `x` between `start` and `end`, clamped to `[0, 1]`. */
export function reverseLerp(x: number, start: number, end: number): number {
    return clamp((x - start) / (end - start), 0, 1);
}

/**
 * Evaluates cubic Hermite smoothstep interpolation (`3t^2 - 2t^3`) of `x` between `start` and `end`,
 * clamped to `[0, 1]`.
 */
export function smoothstep(x: number, start: number, end: number): number {
    x = reverseLerp(x, start, end);
    return x * x * (3 - 2 * x);
}

/**
 * Evaluates quintic smootherstep interpolation (`6t^5 - 15t^4 + 10t^3`) of `x` between `start` and `end`,
 * clamped to `[0, 1]`.
 */
export function smootherstep(x: number, start: number, end: number): number {
    x = reverseLerp(x, start, end);
    return x * x * x * (x * (6 * x - 15) + 10);
}

/**
 * Approximates the Gauss error function `erf(x)` using the Abramowitz & Stegun 7.1.26 polynomial approximation.
 * Handles `0`, `±Infinity`, and `NaN` directly.
 */
export function erf(x: number): number {
    if (x === 0)
        return 0;

    if (x === Infinity)
        return 1;

    if (x === -Infinity)
        return -1;

    if (Number.isNaN(x))
        return Number.NaN;

    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const tau = t * (0.254829592
        + t * (-0.284496736
            + t * (1.421413741
                + t * (-1.453152027
                    + t * 1.061405429))));

    const erf = 1 - tau * Math.exp(-x * x);

    return x >= 0 ? erf : -erf;
}

/**
 * Approximates the inverse Gauss error function `erf^-1(x)` using Winitzki's approximation
 * with a tail correction for `|x| >= 0.85`.
 * Returns `-Infinity` for `x <= -1` and `Infinity` for `x >= 1`.
 */
export function erfInv(x: number): number {
    if (x <= -1)
        return -Infinity;

    if (x >= 1)
        return Infinity;

    if (x === 0)
        return 0;

    const a = 0.147;
    const sign = Math.sign(x);

    x = Math.abs(x);

    const ln = Math.log(1 - x * x);
    const t1 = 2 / (Math.PI * a) + ln / 2;
    const t2 = ln / a;
    const baseApproximate = Math.sqrt(t1 * t1 - t2) - t1;
    const c = x >= 0.85 ? pow((x - 0.85) / 0.293, 8) : 0;

    return sign * (Math.sqrt(baseApproximate) + c);
}