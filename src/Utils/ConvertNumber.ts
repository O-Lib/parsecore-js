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

/**
 * Narrows a numeric value (or numeric string) to IEEE 754 single precision (`float32`).
 * Used throughout geometry and timing calculations to match osu!'s 32-bit float rounding.
 *
 * @param value - Number or base-10 numeric string to convert.
 * @throws If a string input is blank or uses a non-decimal prefix (`0x`, `0b`, `0o`).
 */
export function toF32(value: number | string): number {
    return Math.fround(toNumberStrict(value));
}

/**
 * Truncates a number (or numeric string) toward zero into a signed 32-bit integer.
 *
 * @param value - Number or base-10 numeric string to truncate.
 * @throws If the input is `NaN`, cannot be parsed, or falls outside the 32-bit signed integer range.
 */
export function toInt(value: number | string): number {
    const n = toNumberStrict(value);

    if (Number.isNaN(n))
        throw new Error("Not a number.");

    value = Math.trunc(n);

    if (value < -2147483648)
        throw new Error("Value is too low.");

    if (value > 2147483647)
        throw new Error("Value is too high.");

    return value | 0;
}

/** Coerces a number to an unsigned 32-bit integer via zero-fill right shift. */
export function toUInt(value: number): number {
    return value >>> 0;
}

/**
 * Attempts to parse a base-10 integer string within the signed 32-bit range.
 *
 * @param value - Input string to parse. Leading and trailing whitespace is ignored.
 * @returns The parsed 32-bit integer, or `undefined` if the input is missing, non-integer, or out of range.
 */
export function tryParseInt(value?: string): number | undefined {
    if (value === undefined)
        return undefined;

    const s = value.trim();

    if (!/^[+-]?\d+$/.test(s))
        return undefined;

    const n = Number(s);

    if (n < -2147483648 || n > 2147483647)
        return undefined;

    return n;
}

/**
 * Converts a number or base-10 numeric string to a `number`, rejecting empty strings
 * and hexadecimal, binary, or octal literals that JavaScript's `Number()` would otherwise accept.
 *
 * @param value - Value to normalize.
 * @throws If a string input is blank or starts with a `0x`, `0b`, or `0o` prefix.
 */
export function toNumberStrict(value: number | string): number {
    if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed === "" || /^[+-]?0[xbo]/i.test(trimmed))
            throw new Error("Not a number.");

        value = Number(trimmed);
    }

    return value;
}