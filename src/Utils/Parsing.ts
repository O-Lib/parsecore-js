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

import {toF32, toNumberStrict} from "./ConvertNumber";

/** Maximum absolute coordinate value permitted when decoding hit object positions from a beatmap. */
export const MAX_COORDINATE_VALUE = 131072;
const MAX_PARSE_VALUE = 2147483647; //Max value of int 32 bits

/**
 * Parses a base-10 numeric string into a `float32` value within `[-parseLimit, parseLimit]`.
 *
 * @param input - Numeric string to parse.
 * @param parseLimit - Symmetric magnitude bound (defaults to `float32(2147483647)`).
 * @param allowNaN - Whether `NaN` results are allowed instead of throwing (defaults to `false`).
 * @throws If `input` is invalid, out of range, or `NaN` when `allowNaN` is `false`.
 */
export function parseFloat32(
    input: string, parseLimit = toF32(MAX_PARSE_VALUE), allowNaN = false
): number {
    const value = toF32(input);

    if (value < -parseLimit)
        throw new Error("Value is too low.");

    if (value > parseLimit)
        throw new Error("Value is too high.");

    if (!allowNaN && Number.isNaN(value))
        throw new Error("Not a number.");

    return value;
}

/**
 * Parses a base-10 numeric string into a `float64` number within `[-parseLimit, parseLimit]`.
 *
 * @param input - Numeric string to parse.
 * @param parseLimit - Symmetric magnitude bound (defaults to `2147483647`).
 * @param allowNaN - Whether `NaN` results are allowed instead of throwing (defaults to `false`).
 * @throws If `input` is invalid, out of range, or `NaN` when `allowNaN` is `false`.
 */
export function parseNumber(input: string, parseLimit = MAX_PARSE_VALUE, allowNaN = false): number {
    const value = toNumberStrict(input);

    if (value < -parseLimit)
        throw new Error("Value is too low.");

    if (value > parseLimit)
        throw new Error("Value is too high.");

    if (!allowNaN && Number.isNaN(value))
        throw new Error("Not a number.");

    return value;
}

/**
 * Parses a base-10 integer string within `[-parseLimit, parseLimit]`.
 *
 * @param input - Integer string to parse (leading and trailing whitespace is ignored).
 * @param parseLimit - Symmetric magnitude bound (defaults to `2147483647`).
 * @throws If `input` is not a base-10 integer or exceeds `parseLimit`.
 */
export function parseInt32(input: string, parseLimit = MAX_PARSE_VALUE): number {
    const trimmed = input.trim()

    if (!/^[+-]?\d+$/.test(trimmed))
        throw new Error("Not a number.")

    const value = Number(trimmed)
    if (!Number.isInteger(value))
        throw new Error("Not a integer.");

    if (value < -parseLimit)
        throw new Error("Value is too low.");

    if (value > parseLimit)
        throw new Error("Value is too high.");

    return value;
}