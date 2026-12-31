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

import type {TimingTable} from "./types";

// Fallback beat length (60 BPM = 1000 ms/beat) matching osu!'s TimingControlPoint.DEFAULT_BEAT_LENGTH.
const DEFAULT_BEAT_LENGTH = 1000;

/**
 * Binary-searches a sorted ascending array for the first index `i` in
 * `[0, length)` where `values[i] >= target`.
 *
 * @param values - Sorted ascending numeric array or typed array.
 * @param target - Value to search for.
 * @param length - Effective prefix length to search (defaults to `values.length`).
 * @returns Insertion index in `[0, length]`.
 */
export function lowerBound(
    values: Float64Array | Float32Array | readonly number[],
    target: number,
    length = values.length
): number {
    let lo = 0;
    let hi = length;

    while (lo < hi) {
        const mid = (lo + hi) >>> 1;

        if (values[mid] < target)
            lo = mid + 1;
        else
            hi = mid;
    }

    return lo;
}

/**
 * Finds the index of the latest control point whose timestamp is `<= time` in a
 * sorted ascending timestamp array.
 *
 * @param times - Sorted ascending timestamps in milliseconds.
 * @param time - Query timestamp in milliseconds.
 * @returns Last index `i` with `times[i] <= time`, or `-1` if `times` is empty or `time < times[0]`.
 */
export function activeIndexAt(times: Float64Array, time: number): number {
    const len = times.length;
    if (len === 0 || time < times[0])
        return -1;
    if (time >= times[len - 1])
        return len - 1;

    let lo = 0;
    let hi = len - 1;

    while (lo < hi) {
        // Upper midpoint bias prevents stalling when assigning lo = mid.
        const mid = (lo + hi + 1) >>> 1;

        if (times[mid] <= time)
            lo = mid;
        else
            hi = mid - 1;
    }

    return lo;
}

/**
 * Returns the active uninherited beat length (in milliseconds) at `time`.
 *
 * Matches osu!'s `ControlPointInfo.TimingPointAt`: timestamps before the first
 * timing point inherit the first timing point's beat length, and an empty table
 * falls back to `1000` ms (60 BPM).
 *
 * @param timing - Beatmap timing table.
 * @param time - Query timestamp in milliseconds.
 * @returns Beat length in milliseconds.
 */
export function beatLengthAt(timing: TimingTable, time: number): number {
    const len = timing.beatTimes.length;
    if (len === 0)
        return DEFAULT_BEAT_LENGTH;

    const index = activeIndexAt(timing.beatTimes, time);
    return index === -1 ? timing.beatLengths[0] : timing.beatLengths[index];
}

/**
 * Returns the active slider velocity multiplier at `time` (defaults to `1`
 * before the first velocity control point).
 *
 * @param timing - Beatmap timing table.
 * @param time - Query timestamp in milliseconds.
 * @returns Slider velocity multiplier.
 */
export function sliderVelocityAt(timing: TimingTable, time: number): number {
    const index = activeIndexAt(timing.velocityTimes, time);
    return index === -1 ? 1 : timing.velocityMultipliers[index];
}

/**
 * Returns whether slider ticks should be generated at `time` (defaults to `true`
 * before the first velocity control point).
 *
 * @param timing - Beatmap timing table.
 * @param time - Query timestamp in milliseconds.
 * @returns `true` if slider ticks are enabled at `time`.
 */
export function generateTicksAt(timing: TimingTable, time: number): boolean {
    const index = activeIndexAt(timing.velocityTimes, time);
    return index === -1 ? true : timing.generateTicks[index] !== 0;
}

/**
 * Returns the active scroll speed multiplier at `time` (defaults to `1` before
 * the first effect control point).
 *
 * @param timing - Beatmap timing table.
 * @param time - Query timestamp in milliseconds.
 * @returns Scroll speed multiplier.
 */
export function scrollSpeedAt(timing: TimingTable, time: number): number {
    const index = activeIndexAt(timing.effectTimes, time);
    return index === -1 ? 1 : timing.scrollSpeeds[index];
}

/**
 * Returns whether Kiai time is active at `time` (defaults to `false` before the
 * first effect control point).
 *
 * @param timing - Beatmap timing table.
 * @param time - Query timestamp in milliseconds.
 * @returns `true` if Kiai mode is active at `time`.
 */
export function isKiaiAt(timing: TimingTable, time: number): boolean {
    const index = activeIndexAt(timing.effectTimes, time);
    return index === -1 ? false : timing.kiaiFlags[index] !== 0;
}