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

import {type ColorRGBA, CountdownMode} from "../core/types";

/** Maximum absolute coordinate/length value accepted by osu! C# `Parsing.MAX_COORDINATE_VALUE`. */
export const MAX_COORDINATE_VALUE = 131072;
const MAX_INT32 = 2147483647;
const MIN_INT32 = -2147483648;
const MAX_F32_LIMIT = Math.fround(MAX_INT32);

/**
 * Parses a signed 32-bit decimal integer within `[-limit, limit]`, matching osu! C# `Parsing.ParseInt`.
 *
 * @param raw - Raw token string (surrounding ASCII whitespace allowed).
 * @param limit - Symmetric absolute bound (defaults to `2147483647`).
 * @returns The parsed 32-bit integer.
 */
export function readInt32(raw: string, limit = MAX_INT32): number {
    const value = tryReadInt32(raw);

    if (value === undefined)
        throw new Error("Not a number.");
    if (value < -limit)
        throw new RangeError("Value is too low.");
    if (value > limit)
        throw new RangeError("Value is too high.");

    return value;
}

/**
 * Attempts to parse a strict decimal signed 32-bit integer without allocating intermediate trimmed strings.
 *
 * @param raw - Raw token string.
 * @returns The parsed integer in `[-2147483648, 2147483647]`, or `undefined` if invalid or out of range.
 */
export function tryReadInt32(raw: string): number | undefined {
    let start = 0;
    let end = raw.length;

    while (start < end && raw.charCodeAt(start) <= 32) {
        start++;
    }
    while (end > start && raw.charCodeAt(end - 1) <= 32) {
        end--;
    }

    if (start === end)
        return undefined;

    let index = start;
    const first = raw.charCodeAt(index);

    // Optional leading '+' (43) or '-' (45) sign must be followed by at least one digit.
    if (first === 43 || first === 45) {
        index++;
        if (index === end)
            return undefined;
    }

    for (let i = index; i < end; i++) {
        const c = raw.charCodeAt(i);
        if (c < 48 || c > 57)
            return undefined;
    }

    const value = Number(raw.slice(start, end));
    if (value < MIN_INT32 || value > MAX_INT32)
        return undefined;

    return value;
}

/**
 * Parses an IEEE-754 float64 within `[-limit, limit]`, matching osu! C# `Parsing.ParseDouble`.
 *
 * @param raw - Raw numeric token.
 * @param limit - Symmetric absolute bound (defaults to `MAX_INT32`).
 * @param allowNaN - When `true`, `NaN` tokens are returned instead of throwing (used for `.osu` timing points).
 * @returns Parsed double-precision floating-point value.
 */
export function readFloat64(raw: string, limit = MAX_INT32, allowNaN = false): number {
    const value = toStrictNumber(raw);

    if (value < -limit)
        throw new RangeError("Value is too low.");
    if (value > limit)
        throw new RangeError("Value is too high.");
    if (!allowNaN && Number.isNaN(value))
        throw new Error("Not a number.");

    return value;
}

/**
 * Parses a number rounded to IEEE-754 float32 via `Math.fround` before range checking,
 * matching osu! C# `Parsing.ParseFloat`.
 *
 * @param raw - Raw numeric token.
 * @param limit - Symmetric absolute bound (defaults to `Math.fround(MAX_INT32)`).
 * @param allowNaN - When `true`, `NaN` tokens are returned instead of throwing.
 * @returns Parsed single-precision floating-point value.
 */
export function readFloat32(raw: string, limit = MAX_F32_LIMIT, allowNaN = false): number {
    // Round to float32 before bounds checking to match C# single-precision overflow/rounding behavior.
    const value = Math.fround(toStrictNumber(raw));

    if (value < -limit)
        throw new RangeError("Value is too low.");
    if (value > limit)
        throw new RangeError("Value is too high.");
    if (!allowNaN && Number.isNaN(value))
        throw new Error("Not a number.");

    return value;
}

/**
 * Removes a trailing `//` inline comment from a `.osu` line.
 * Only strips when `//` appears after index 0 (full-line comments are filtered earlier).
 */
export function stripInLineComment(line: string): string {
    const index = line.indexOf("//")
    return index > 0 ? line.slice(0, index) : line
}

/**
 * Normalizes a `.osu` storyboard/event asset path by unescaping doubled backslashes,
 * stripping surrounding double quotes, and converting backslashes to forward slashes.
 */
export function cleanAssetPath(raw: string): string {
    let s = raw.replaceAll("\\\\", "\\")
    let start = 0
    let end = s.length

    // Strip surrounding '"' (ASCII 34) characters.
    while (start < end && s.charCodeAt(start) === 34) {
        start++
    }

    while (end > start && s.charCodeAt(end - 1) === 34) {
        end--
    }

    if (start > 0 || end < s.length)
        s = s.slice(start, end)

    return s.replaceAll("\\", "/")
}

/**
 * Parses a legacy `.osu` sample set identifier from either a numeric ID or a named bank (`None`, `Normal`, `Soft`, `Drum`).
 */
export function parseSampleBankId(raw: string): number {
    const numeric = tryReadInt32(raw)
    if (numeric !== undefined)
        return numeric

    switch (raw.trim().toLowerCase()) {
        case "none":
            return 0
        case "normal":
            return 1
        case "soft":
            return 2
        case "drum":
            return 3
        default:
            throw new Error(`Invalid sample bank: ${raw}`)
    }
}

/**
 * Maps a numeric `.osu` sample bank ID (`0`/`1` = `"normal"`, `2` = `"soft"`, `3` = `"drum"`)
 * to its canonical lowercase bank name.
 */
export function sampleBankIdToName(id: number): string {
    switch (id) {
        case 0:
        case 1:
            return "normal"
        case 2:
            return "soft"
        case 3:
            return "drum"
        default:
            return String(id).toLowerCase()
    }
}

/**
 * Parses a `.osu` `[General]` `Countdown` setting from either its numeric enum value (`0..3`) or name.
 */
export function parseCountdownMode(raw: string): CountdownMode {
    const numeric = tryReadInt32(raw)
    if (numeric !== undefined) {
        if (numeric >= 0 && numeric <= 3)
            return numeric as CountdownMode

        throw new Error(`Invalid countdown mode: ${raw}`)
    }

    switch (raw.trim().toLowerCase()) {
        case "none":
            return CountdownMode.None
        case "normal":
            return CountdownMode.Normal
        case "half":
        case "halfspeed":
            return CountdownMode.HalfSpeed
        case "double":
        case "doublespeed":
            return CountdownMode.DoubleSpeed

        default:
            throw new Error(`Invalid countdown mode: ${raw}`)
    }
}

/**
 * Parses a comma-separated RGB or RGBA colour value (`r,g,b[,a]`).
 *
 * @param raw - Comma-separated channel string.
 * @param allowAlpha - When `false`, forces alpha to `255` even if a 4th channel is present (matching osu! `[Colours]` legacy parsing).
 * @returns Parsed `ColorRGBA` with channels in `0..255`.
 */
export function parseColorRgba(raw: string, allowAlpha: boolean): ColorRGBA {
    const parts = raw.split(",")
    if (parts.length !== 3 && parts.length !== 4)
        throw new Error(`Invalid color format: ${raw}`)

    const r = readByte(parts[0])
    const g = readByte(parts[1])
    const b = readByte(parts[2])
    const a = allowAlpha && parts.length === 4 ? readByte(parts[3]) : 255

    return {r, g, b, a}
}

/** Parses a single unsigned 8-bit integer colour channel (`0..255`). */
function readByte(raw: string): number {
    const v = tryReadInt32(raw)
    if (v === undefined || v < 0 || v > 255)
        throw new Error("Color channel must be an integer between 0 and 255.")

    return v
}

/**
 * Converts a trimmed string to a JavaScript number while rejecting empty strings and
 * JS-only radix prefixes (`0x`, `0b`, `0o`) so numeric parsing matches C# decimal semantics.
 */
function toStrictNumber(raw: string): number {
    let start = 0
    let end = raw.length

    while (start < end && raw.charCodeAt(start) <= 32) {
        start++
    }

    while (end > start && raw.charCodeAt(end - 1) <= 32) {
        end--
    }

    if (start === end)
        throw new Error("Not a number.")

    let index = start
    const c0 = raw.charCodeAt(index)
    if (c0 === 43 || c0 === 45)
        index++

    // Reject 0x / 0b / 0o literals that JS Number() accepts but C# float/double.Parse rejects.
    if (index + 1 < end && raw.charCodeAt(index) === 48) {
        const c1 = raw.charCodeAt(index + 1) | 32
        if (c1 === 120 || c1 === 98 || c1 === 111)
            throw new Error("Not a number.")
    }

    const token = raw.slice(start, end)
    const value = Number(token)
    if (Number.isNaN(value) && token.toLowerCase() !== "nan")
        throw new Error("Not a number.")

    return value
}