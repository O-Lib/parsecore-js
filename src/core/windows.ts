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

import {mapRange, mapRangeInt} from "./scaling";

/** Maximum osu!standard preempt time at AR 0 (ms). */
export const OSU_PREEMPT_MAX = 1800;
/** Midpoint osu!standard preempt time at AR 5 (ms). */
export const OSU_PREEMPT_MID = 1200;
/** Minimum osu!standard preempt time at AR 10 (ms). */
export const OSU_PREEMPT_MIN = 450;
// Fixed miss window (ms) in osu!standard regardless of Overall Difficulty.
const OSU_MISS_WINDOW = 400;

/**
 * Half-width judgment windows (in milliseconds) for osu!standard.
 */
export interface OsuTimingWindows {
    readonly great: number;
    readonly ok: number;
    readonly meh: number;
    readonly miss: number;
}

/**
 * Half-width judgment windows (in milliseconds) for osu!taiko.
 */
export interface TaikoTimingWindows {
    readonly great: number;
    readonly ok: number;
    readonly miss: number;
}

/**
 * Object approach visibility durations (in milliseconds) for osu!standard.
 */
export interface ApproachTiming {
    readonly preempt: number;
    readonly fadeIn: number;
}

/**
 * Computes osu!standard hit windows (300 / 100 / 50 / Miss) in milliseconds
 * for the given Overall Difficulty (`od`), matching `OsuHitWindows`.
 *
 * @param od - Overall Difficulty (post-EZ/HR/DA, pre-clock-rate).
 * @returns Half-width timing windows in milliseconds.
 */
export function osuTimingWindows(od: number): OsuTimingWindows {
    // Subtracting 0.5 ms matches osu!lazer's integer-millisecond parity adjustment for osu!stable.
    return {
        great: Math.floor(mapRange(od, 80, 50, 20)) - 0.5,
        ok: Math.floor(mapRange(od, 140, 100, 60)) - 0.5,
        meh: Math.floor(mapRange(od, 200, 150, 100)) - 0.5,
        miss: OSU_MISS_WINDOW
    };
}

/**
 * Computes osu!standard approach `preempt` and `fadeIn` durations (in milliseconds)
 * for the given Approach Rate (`ar`), matching `OsuHitObject.ApplyDefaultsToSelf`.
 *
 * @param ar - Approach Rate (post-EZ/HR/DA, pre-clock-rate).
 * @returns Approach preempt and fade-in durations in milliseconds.
 */
export function osuApproachTiming(ar: number): ApproachTiming {
    const preempt = mapRangeInt(ar, OSU_PREEMPT_MAX, OSU_PREEMPT_MID, OSU_PREEMPT_MIN);
    const fadeIn = 400 * Math.min(1, preempt / OSU_PREEMPT_MIN);

    return {preempt, fadeIn};
}

/**
 * Computes osu!taiko hit windows (Great / OK / Miss) in milliseconds for the
 * given Overall Difficulty (`od`), matching `TaikoHitWindows`.
 *
 * @param od - Overall Difficulty (post-EZ/HR/DA, pre-clock-rate).
 * @returns Half-width timing windows in milliseconds.
 */
export function taikoTimingWindows(od: number): TaikoTimingWindows {
    // Subtracting 0.5 ms matches osu!lazer's integer-millisecond parity adjustment for osu!stable.
    return {
        great: Math.floor(mapRange(od, 50, 35, 20)) - 0.5,
        ok: Math.floor(mapRange(od, 120, 80, 50)) - 0.5,
        miss: Math.floor(mapRange(od, 135, 95, 70)) - 0.5
    };
}