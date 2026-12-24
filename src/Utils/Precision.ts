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

import {toF32} from "./ConvertNumber";
import {Vector2} from "./Vector2";

const F64_EPSILON = 1e-7;
const F32_EPSILON = toF32(1e-3);

/**
 * Checks whether two `float64` numbers are within `acceptableDifference` of each other.
 *
 * @param value1 - First value to compare.
 * @param value2 - Second value to compare.
 * @param acceptableDifference - Maximum allowed absolute difference (defaults to `1e-7`).
 */
export function almostEquals(value1: number, value2: number, acceptableDifference?: number): boolean;
/**
 * Checks whether both components of two vectors are within `acceptableDifference` using `float32` precision.
 *
 * @param value1 - First vector to compare.
 * @param value2 - Second vector to compare.
 * @param acceptableDifference - Maximum allowed per-axis difference (defaults to `float32(1e-3)`).
 */
export function almostEquals(value1: Vector2, value2: Vector2, acceptableDifference?: number): boolean;
export function almostEquals(
    value1: number | Vector2, value2: number | Vector2, acceptableDifference?: number
): boolean {
    if (value1 instanceof Vector2 && value2 instanceof Vector2) {
        const diff = acceptableDifference ?? F32_EPSILON;
        return almostEqualsF32(value1.x, value2.x, diff)
            && almostEqualsF32(value1.y, value2.y, diff);
    }

    const diff = acceptableDifference ?? F64_EPSILON;
    return Math.abs((value1 as number) - (value2 as number)) <= diff;
}

/**
 * Checks whether two numbers are within `acceptableDifference` after narrowing all operands and subtraction to `float32`.
 *
 * @param value1 - First value to compare.
 * @param value2 - Second value to compare.
 * @param acceptableDifference - Maximum allowed absolute difference (defaults to `float32(1e-3)`).
 */
export function almostEqualsF32(
    value1: number, value2: number, acceptableDifference: number = F32_EPSILON
): boolean {
    return toF32(Math.abs(toF32(toF32(value1) - toF32(value2)))) <= toF32(acceptableDifference);
}

/**
 * Checks whether `value1` exceeds `value2` by strictly more than `acceptableDifference` (`float64`).
 *
 * @param value1 - Value expected to be larger.
 * @param value2 - Reference value.
 * @param acceptableDifference - Minimum margin required (defaults to `1e-7`).
 */
export function definitelyBigger(value1: number, value2: number, acceptableDifference = F64_EPSILON): boolean {
    return value1 - acceptableDifference > value2;
}

/**
 * Checks whether `value1` exceeds `value2` by strictly more than `acceptableDifference` using `float32` arithmetic.
 *
 * @param value1 - Value expected to be larger.
 * @param value2 - Reference value.
 * @param acceptableDifference - Minimum margin required (defaults to `float32(1e-3)`).
 */
export function definitelyBiggerF32(
    value1: number, value2: number, acceptableDifference: number = F32_EPSILON
): boolean {
    return toF32(toF32(value1) - toF32(acceptableDifference)) > toF32(value2);
}