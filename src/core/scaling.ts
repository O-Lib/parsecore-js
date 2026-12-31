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

import {bankersRound, clamp} from "./math";
import type {GameMode} from "./types";

// Historical osu!stable broken rounding allowance (1.00041f) used in hitobject radius calculation.
const ROUNDING_ALLOWANCE = Math.fround(1.00041);
const CS_WEIGHT = Math.fround(0.7);

/**
 * Piecewise-linear difficulty scaling anchored at difficulty values `0`, `5`,
 * and `10`, matching osu!lazer's `IBeatmapDifficultyInfo.DifficultyRange`.
 *
 * @param value - Difficulty parameter (e.g., AR, OD, or CS; may lie outside `[0, 10]`).
 * @param at0 - Output value at difficulty `0`.
 * @param at5 - Output value at difficulty `5`.
 * @param at10 - Output value at difficulty `10`.
 * @returns Piecewise-linearly interpolated output.
 */
export function mapRange(value: number, at0: number, at5: number, at10: number): number {
    if (value > 5)
        return at5 + ((at10 - at5) * (value - 5)) / 5;
    if (value < 5)
        return at5 + ((at5 - at0) * (value - 5)) / 5;

    return at5;
}

/**
 * Integer-truncated variant of {@link mapRange} (truncates toward zero via `| 0`,
 * matching C# `(int)DifficultyRange(...)`).
 *
 * @param value - Difficulty parameter.
 * @param at0 - Output value at difficulty `0`.
 * @param at5 - Output value at difficulty `5`.
 * @param at10 - Output value at difficulty `10`.
 * @returns Truncated integer output.
 */
export function mapRangeInt(value: number, at0: number, at5: number, at10: number): number {
    return mapRange(value, at0, at5, at10) | 0;
}

/**
 * Inverse of {@link mapRange}, recovering the difficulty parameter from a mapped
 * value (matching osu!lazer's `InverseDifficultyRange`).
 *
 * @param mapped - Scaled value (e.g., preempt ms or hit window ms).
 * @param at0 - Output value at difficulty `0`.
 * @param at5 - Output value at difficulty `5`.
 * @param at10 - Output value at difficulty `10`.
 * @returns Corresponding difficulty value on the `0`–`10` scale.
 */
export function unmapRange(mapped: number, at0: number, at5: number, at10: number): number {
    if (Math.sign(mapped - at5) === Math.sign(at10 - at5))
        return ((mapped - at5) / (at10 - at5)) * 5 + 5;

    return ((mapped - at5) / (at5 - at0)) * 5 + 5;
}

/**
 * Applies a slider-velocity multiplier to a beat length with osu!'s per-mode
 * inherited timing point clamping rules.
 *
 * @param sliderVelocity - Slider velocity multiplier (`> 0`).
 * @param beatLength - Base uninherited beat length in milliseconds.
 * @param mode - Game mode (`osu`/`catch` clamp SV to `0.1x`–`10x`; `taiko`/`mania` to `0.01x`–`10x`).
 * @returns Effective beat length in milliseconds.
 */
export function adjustedBeatLength(sliderVelocity: number, beatLength: number, mode: GameMode): number {
    const svAsBeatLength = -100 / sliderVelocity;
    if (svAsBeatLength >= 0)
        return beatLength;

    // Inherited timing points are stored as negative percentages clamped to [10, 1000] or [10, 10000].
    const maxClamp = mode === "osu" || mode === "catch" ? 1000 : 10000;
    const bpmMultiplier = clamp(Math.fround(-svAsBeatLength), 10, maxClamp) / 100;

    return beatLength * bpmMultiplier;
}

/**
 * Computes the float32 hit-object scale factor from Circle Size (`CS`),
 * matching `OsuBeatmapConverter` / `CatchBeatmapConverter`.
 *
 * @param cs - Circle Size value.
 * @param withRoundAllowance - If `true`, multiplies by osu!stable's `1.00041f` rounding allowance.
 * @returns Float32 object scale factor (multiply by `64` osu!px for hitobject radius).
 */
export function circleSizeScale(cs: number, withRoundAllowance = false): number {
    const value = Math.fround(1 - CS_WEIGHT * scaleAxis(cs));

    let scale = Math.fround(value / 2);
    if (withRoundAllowance)
        scale = Math.fround(scale * ROUNDING_ALLOWANCE);

    return scale;
}

/**
 * Computes osu!stable's legacy integer star multiplier (`0`–`10`), used by
 * osu!mania conversion to determine lane counts and pattern weights.
 *
 * @param hp - HP Drain Rate.
 * @param od - Overall Difficulty.
 * @param cs - Circle Size.
 * @param objectCount - Total hit object count.
 * @param drainSeconds - Drain time in seconds (`0` saturates density to `16`).
 * @returns Banker-rounded integer legacy star rating.
 */
export function legacyPeppyStarMultiplier(
    hp: number,
    od: number,
    cs: number,
    objectCount: number,
    drainSeconds: number
): number {
    const density = drainSeconds !== 0
        ? clamp(Math.fround(Math.fround(objectCount / drainSeconds) * 8), 0, 16)
        : 16;

    const total = hp + od + cs + density;
    return bankersRound((total / 38) * 5) | 0;
}

/**
 * Centers and normalizes a `0`–`10` difficulty value onto `[-1, 1]`.
 */
function scaleAxis(value: number): number {
    return (value - 5) / 5;
}