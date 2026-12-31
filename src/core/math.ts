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

/** Exact double-precision `sqrt(2)` constant used for C# parity. */
// biome-ignore lint/suspicious/noApproximativeNumericConstant: Exact last-bit constant required for parity
export const SQRT2 = 1.4142135623730950;
// Default tolerances matching osu.Framework's Precision.DOUBLE_EPSILON and FLOAT_EPSILON.
const F64_EPSILON = 1e-7;
const F32_EPSILON = Math.fround(1e-3);

/**
 * Restricts `value` to the inclusive range `[min, max]`.
 *
 * @param value - Input value to clamp.
 * @param min - Lower bound.
 * @param max - Upper bound.
 * @returns `min` if `value < min`, `max` if `value > max`, otherwise `value`.
 */
export function clamp(value: number, min: number, max: number): number {
    if (value < min)
        return min;
    else if (value > max)
        return max;

    return value;
}

/**
 * Linearly interpolates between `a` and `b` using factor `t`.
 *
 * @param a - Start value (returned when `t === 0`).
 * @param b - End value (returned when `t === 1`).
 * @param t - Interpolation parameter (not clamped).
 * @returns Interpolated value `a * (1 - t) + b * t`.
 */
export function lerp(a: number, b: number, t: number): number {
    return a * (1 - t) + b * t;
}

/**
 * Inverse linear interpolation mapping `value` from `[start, end]` into `[0, 1]`,
 * clamped at both ends.
 *
 * @param value - Input value.
 * @param start - Range start mapping to `0`.
 * @param end - Range end mapping to `1`.
 * @returns Normalized position in `[0, 1]`.
 */
export function unlerp(value: number, start: number, end: number): number {
    return clamp((value - start) / (end - start), 0, 1);
}

/**
 * Cubic Hermite smoothstep interpolation (`3t^2 - 2t^3`) over `[start, end]`.
 *
 * @param x - Input value.
 * @param start - Lower edge where the output reaches `0`.
 * @param end - Upper edge where the output reaches `1`.
 * @returns Smoothly interpolated value in `[0, 1]`.
 */
export function smoothstep(x: number, start: number, end: number): number {
    const t = unlerp(x, start, end);
    return t * t * (3 - 2 * t);
}

/**
 * Ken Perlin's quintic smootherstep interpolation (`6t^5 - 15t^4 + 10t^3`) over `[start, end]`.
 *
 * @param x - Input value.
 * @param start - Lower edge where the output reaches `0`.
 * @param end - Upper edge where the output reaches `1`.
 * @returns Smoothly interpolated value in `[0, 1]` with zero 1st and 2nd derivatives at endpoints.
 */
export function smootherstep(x: number, start: number, end: number): number {
    const t = unlerp(x, start, end);
    return t * t * t * (t * (6 * t - 15) + 10);
}

/**
 * Symmetric smoothstep bell over `[0, 1]` that rises from `0` at `x = 0` to `1`
 * at `x = 0.5`, then falls symmetrically back to `0` at `x = 1`.
 *
 * @param x - Normalized input value.
 * @returns Symmetric smoothstep weight in `[0, 1]`.
 */
export function symmetricSmoothstep(x: number): number {
    const t = clamp((0.5 - Math.abs(x - 0.5)) * 2, 0, 1);
    return t * t * (3 - 2 * t);
}

/**
 * Evaluates osu!'s Gaussian-like bell curve `multiplier * exp(-e * ((x - mean) / width)^2)`.
 *
 * @param x - Evaluation point.
 * @param mean - Center of the bell curve.
 * @param width - Spread factor controlling curve width.
 * @param multiplier - Peak amplitude at `x === mean` (default `1`).
 * @returns Curve value at `x`.
 */
export function bellCurve(x: number, mean: number, width: number, multiplier = 1): number {
    const d = x - mean;
    // Matches osu!lazer DifficultyCalculationUtils.BellCurve (uses Math.E in the exponent).
    return multiplier * Math.exp(Math.E * -((d * d) / (width * width)));
}

/**
 * Evaluates the logistic sigmoid function `maxValue / (1 + exp(steepness * (midpoint - x)))`.
 *
 * @param x - Input value.
 * @param midpoint - Inflection point where output equals `maxValue / 2`.
 * @param steepness - Growth rate around the midpoint.
 * @param maxValue - Upper asymptote (default `1`).
 * @returns Sigmoid output in `(0, maxValue)`.
 */
export function sigmoid(x: number, midpoint: number, steepness: number, maxValue = 1): number {
    return maxValue / (1 + Math.exp(steepness * (midpoint - x)));
}

/**
 * Evaluates the pre-scaled logistic function `maxValue / (1 + exp(exponent))`.
 *
 * @param exponent - Pre-computed exponent passed directly to `Math.exp`.
 * @param maxValue - Upper asymptote (default `1`).
 * @returns Logistic output in `(0, maxValue)`.
 */
export function sigmoidExp(exponent: number, maxValue = 1): number {
    return maxValue / (1 + Math.exp(exponent));
}

/**
 * Raises `x` to `exponent`, using direct multiplication fast paths for small
 * non-negative integer exponents (`0` through `5`).
 *
 * @param x - Base value.
 * @param exponent - Power to raise `x` to.
 * @returns `x ** exponent`.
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
 * Computes the L^p norm `(a^p + b^p + c^p + d^p)^(1/p)` for 2 to 4 non-negative terms.
 *
 * @param p - Norm order (`p > 0`).
 * @param a - First component.
 * @param b - Second component.
 * @param c - Optional third component (omitted when `0`).
 * @param d - Optional fourth component (omitted when `0`).
 * @returns Combined p-norm magnitude.
 */
export function pNorm(p: number, a: number, b: number, c = 0, d = 0): number {
    let value = pow(a, p) + pow(b, p);
    if (c !== 0)
        value += pow(c, p);
    if (d !== 0)
        value += pow(d, p);

    return value ** (1 / p);
}

/**
 * Rounds `x` to the nearest integer using round-half-to-even (banker's rounding),
 * matching C#'s `Math.Round(double)` (`MidpointRounding.ToEven`).
 *
 * @param x - Finite number to round.
 * @returns Nearest integer, breaking exact `.5` ties toward the even integer.
 */
export function bankersRound(x: number): number {
    const floor = Math.floor(x);
    if (x - floor !== 0.5)
        return Math.round(x);

    return floor % 2 === 0 ? floor : floor + 1;
}

/**
 * Cuts `x` off to a whole number like `x | 0`, but stops at the int32 limits instead of wrapping around.
 *
 * Use it for timestamps: with `| 0`, a time just past the upper limit would turn negative.
 *
 * @param x - Number to convert.
 * @returns Whole number from `-2147483648` to `2147483647`.
 */
export function toInt32(x: number): number {
    return clamp(x, -2147483648, 2147483647) | 0;
}

/**
 * Converts an angle from degrees to radians.
 *
 * @param degrees - Angle in degrees.
 * @returns Angle in radians.
 */
export function degToRad(degrees: number): number {
    return degrees * (Math.PI / 180);
}

/**
 * Checks whether `value` is a normal IEEE-754 float64 (finite, non-zero, and not subnormal),
 * matching C#'s `double.IsNormal`.
 *
 * @param value - Value to inspect.
 * @returns `true` if `value` is finite and `|value| >= 2^-1022`.
 */
export function isNormalFloat(value: number): boolean {
    return Number.isFinite(value) && Math.abs(value) >= 2.2250738585072014e-308;
}

/**
 * Converts a tempo in BPM to the interval in milliseconds between `1/delimiter` beats.
 *
 * @param bpm - Beats per minute.
 * @param delimiter - Beat subdivision denominator (default `4` for 1/4 notes).
 * @returns Interval duration in milliseconds.
 */
export function bpmToMs(bpm: number, delimiter = 4): number {
    return 60000 / delimiter / bpm;
}

/**
 * Converts an interval in milliseconds between `1/delimiter` beats back to BPM.
 *
 * @param ms - Interval duration in milliseconds.
 * @param delimiter - Beat subdivision denominator (default `4` for 1/4 notes).
 * @returns Equivalent tempo in BPM.
 */
export function msToBpm(ms: number, delimiter = 4): number {
    return 60000 / (ms * delimiter);
}

/**
 * Checks whether two float64 values are within `epsilon` of each other,
 * matching osu.Framework's `Precision.AlmostEquals(double, double, double)`.
 *
 * @param a - First value.
 * @param b - Second value.
 * @param epsilon - Maximum allowed absolute difference (default `1e-7`).
 * @returns `true` if `|a - b| <= epsilon`.
 */
export function approxEqual(a: number, b: number, epsilon = F64_EPSILON): boolean {
    return Math.abs(a - b) <= epsilon;
}

/**
 * Checks whether two values are approximately equal under float32 arithmetic,
 * matching osu.Framework's `Precision.AlmostEquals(float, float, float)`.
 *
 * @param a - First value.
 * @param b - Second value.
 * @param epsilon - Maximum allowed float32 difference (default `Math.fround(1e-3)`).
 * @returns `true` if the float32 difference is within `epsilon`.
 */
export function approxEqualF32(a: number, b: number, epsilon = F32_EPSILON): boolean {
    return Math.fround(Math.abs(Math.fround(Math.fround(a) - Math.fround(b)))) <= Math.fround(epsilon);
}

/**
 * Checks whether `a` is strictly greater than `b` beyond a tolerance margin,
 * matching osu.Framework's `Precision.DefinitelyBigger`.
 *
 * @param a - Left-hand value.
 * @param b - Right-hand value.
 * @param epsilon - Tolerance margin (default `1e-7`).
 * @returns `true` if `a - epsilon > b`.
 */
export function strictlyGreater(a: number, b: number, epsilon = F64_EPSILON): boolean {
    return a - epsilon > b;
}

/**
 * Computes the 2D Euclidean distance between `(ax, ay)` and `(bx, by)` in float32
 * precision, matching C# `Vector2.Distance` bit-for-bit.
 *
 * @param ax - First point X coordinate.
 * @param ay - First point Y coordinate.
 * @param bx - Second point X coordinate.
 * @param by - Second point Y coordinate.
 * @returns Float32 Euclidean distance.
 */
export function distance(ax: number, ay: number, bx: number, by: number): number {
    // Intermediate Math.fround calls replicate C# single-precision Vector2 arithmetic.
    const dx = Math.fround(bx - ax);
    const dy = Math.fround(by - ay);
    return Math.fround(Math.sqrt(Math.fround(Math.fround(dx * dx) + Math.fround(dy * dy))));
}

/**
 * Computes the 2D vector magnitude `sqrt(x^2 + y^2)` in float32 precision,
 * matching C# `Vector2.Length` bit-for-bit.
 *
 * @param x - Vector X component.
 * @param y - Vector Y component.
 * @returns Float32 vector length.
 */
export function length(x: number, y: number): number {
    return Math.fround(Math.sqrt(Math.fround(Math.fround(x * x) + Math.fround(y * y))));
}

/**
 * Approximates the Gauss error function `erf(x)` using Abramowitz & Stegun
 * formula 7.1.26 (max error ~1.5e-7), matching osu!lazer's `ErrorFunction.Erf`.
 *
 * @param x - Input value.
 * @returns Approximate value of `erf(x)` in `[-1, 1]`.
 */
export function erf(x: number): number {
    if (x === 0)
        return 0;
    if (x === Number.POSITIVE_INFINITY)
        return 1;
    if (x === Number.NEGATIVE_INFINITY)
        return -1;
    if (Number.isNaN(x))
        return Number.NaN;

    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const tau = t * (
        0.254829592 + t * (
            -0.284496736 + t * (
                1.421413741 + t * (
                    -1.453152027 + t * 1.061405429
                ))));

    const value = 1 - tau * Math.exp(-x * x);
    return x >= 0 ? value : -value;
}

/**
 * Approximates the inverse error function `erf^-1(x)` using Winitzki's formula
 * plus osu!lazer's tail correction for `|x| >= 0.85`.
 *
 * @param x - Probability-like input in `[-1, 1]`.
 * @returns Approximate value of `erf^-1(x)` (or `±Infinity` at `±1`).
 */
export function erfInv(x: number): number {
    if (x <= -1)
        return Number.NEGATIVE_INFINITY;
    if (x >= 1)
        return Number.POSITIVE_INFINITY;
    if (x === 0)
        return 0;

    const a = 0.147;
    const sign = Math.sign(x);
    const absX = Math.abs(x);
    const ln = Math.log(1 - absX * absX);
    const t1 = 2 / (Math.PI * a) + ln / 2;
    const t2 = ln / a;
    const base = Math.sqrt(t1 * t1 - t2) - t1;
    // Tail correction matching osu!lazer ErrorFunction.ErfInv near |x| -> 1.
    const c = absX >= 0.85 ? ((absX - 0.85) / 0.293) ** 8 : 0;

    return sign * (Math.sqrt(base) + c);
}

/**
 * Sanitizes an optional numeric count to a finite non-negative number,
 * falling back to `fallback` when `value` is `undefined`, `NaN`, or `±Infinity`.
 *
 * @param value - Optional numeric input to sanitize.
 * @param fallback - Value returned when `value` is missing or non-finite (default `0`).
 * @returns `Math.max(0, value)` if finite, otherwise `fallback`.
 */
export function nonNeg(value: number | undefined, fallback = 0): number {
    return value !== undefined && Number.isFinite(value) ? Math.max(0, value) : fallback;
}
