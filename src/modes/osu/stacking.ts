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

import {type Point2D, sampleCurve} from "../../core/curve/slider-curve";
import {distance} from "../../core/math";
import {OsuObjectKind, type OsuPreparedMap} from "./types";

/** Maximum distance in osu!px between two objects to be considered stacked. */
const STACK_DISTANCE = 3;
/** Per-stack-height coordinate shift in osu!px at scale 1 (stored as float32 to match osu! C#). */
export const STACK_OFFSET_STEP = Math.fround(-6.4);

/**
 * Computes osu!standard hit object stack heights and writes stacked start/end positions in place.
 *
 * Dispatches to the modern (format >= 6) or legacy (format < 6) stacking algorithm to match
 * osu!lazer's `OsuBeatmapProcessor` exact float32 rounding behavior.
 *
 * @param prepared - Prepared SoA beatmap whose `stackHeight` and `stacked*` arrays are populated.
 * @param formatVersion - Beatmap `.osu` file format version (`>= 6` uses modern stacking).
 * @param stackLeniency - Beatmap `StackLeniency` multiplier (`0..1`) scaling the preempt stack window.
 * @param scale - Circle size scale factor (`(1 - 0.7 * (CS - 5) / 5) / 2`).
 */
export function applyOsuStacking(
    prepared: OsuPreparedMap, formatVersion: number, stackLeniency: number, scale: number
): void {
    const n = prepared.count;
    if (n === 0)
        return;

    // Truncate timePreempt to int32 before float32 multiplication to match osu! C# stackThreshold.
    const stackThreshold = Math.fround((prepared.timePreempt | 0) * Math.fround(stackLeniency));
    prepared.stackHeight.fill(0);

    if (formatVersion >= 6)
        applyModernStacking(prepared, stackThreshold);
    else
        applyLegacyStacking(prepared, stackThreshold);

    // Apply computed stack heights as diagonal (-6.4 * scale * h) shifts in float32.
    const {kind, x, y, endX, endY, stackHeight, stackedX, stackedY, stackedEndX, stackedEndY} = prepared;
    for (let i = 0; i < n; i++) {
        const h = stackHeight[i];
        if (h === 0 || kind[i] === OsuObjectKind.Spinner) {
            stackedX[i] = x[i];
            stackedY[i] = y[i];
            stackedEndX[i] = endX[i];
            stackedEndY[i] = endY[i];
        } else {
            const offset = Math.fround(Math.fround(h * scale) * STACK_OFFSET_STEP);
            stackedX[i] = Math.fround(x[i] + offset);
            stackedY[i] = Math.fround(y[i] + offset);
            stackedEndX[i] = Math.fround(endX[i] + offset);
            stackedEndY[i] = Math.fround(endY[i] + offset);
        }
    }
}

/**
 * Modern osu! stacking algorithm (`.osu` format version >= 6), scanning backwards from the last
 * object so earlier notes receive positive stack heights and circles sitting on slider tails
 * shift downward with negative stack heights.
 *
 * @param p - Prepared beatmap whose `stackHeight` array is mutated in place.
 * @param stackThreshold - Maximum time gap in ms between stacked objects.
 */
function applyModernStacking(p: OsuPreparedMap, stackThreshold: number): void {
    const count = p.count;
    const {kind, startTime, endTime, x, y, endX, endY, stackHeight} = p;

    for (let i = count - 1; i > 0; i--) {
        let idxI = i;
        if (stackHeight[idxI] !== 0 || kind[idxI] === OsuObjectKind.Spinner)
            continue;

        let n = i;

        if (kind[idxI] === OsuObjectKind.Circle) {
            while (--n >= 0) {
                if (kind[n] === OsuObjectKind.Spinner)
                    continue;

                // C# compares integer-truncated times against stackThreshold for circle stacks.
                if ((startTime[idxI] | 0) - (endTime[n] | 0) > stackThreshold)
                    break;

                // When a circle chain lands on a preceding slider's end position, push the
                // overlapping chain below the slider (negative offset) instead of raising the slider.
                if (
                    kind[n] === OsuObjectKind.Slider
                    && distance(endX[n], endY[n], x[idxI], y[idxI]) < STACK_DISTANCE
                ) {
                    const offset = stackHeight[idxI] - stackHeight[n] + 1;
                    const nx = endX[n];
                    const ny = endY[n];

                    for (let j = n + 1; j <= i; j++) {
                        if (distance(nx, ny, x[j], y[j]) < STACK_DISTANCE)
                            stackHeight[j] -= offset;
                    }

                    break;
                }

                if (distance(x[n], y[n], x[idxI], y[idxI]) < STACK_DISTANCE) {
                    stackHeight[n] = stackHeight[idxI] + 1;
                    idxI = n;
                }
            }
        } else if (kind[idxI] === OsuObjectKind.Slider) {
            // Sliders only stack backwards onto an earlier object's end position (using start times).
            while (--n >= 0) {
                if (kind[n] === OsuObjectKind.Spinner)
                    continue;

                if (startTime[idxI] - startTime[n] > stackThreshold)
                    break;

                if (distance(endX[n], endY[n], x[idxI], y[idxI]) < STACK_DISTANCE) {
                    stackHeight[n] = stackHeight[idxI] + 1;
                    idxI = n;
                }
            }
        }
    }
}

/**
 * Legacy osu! stacking algorithm (`.osu` format version < 6), scanning forward from each object.
 *
 * Uses the slider's unrepeated curve endpoint (`t = 1`) rather than its repeat-adjusted tail
 * position to match osu!stable's historical quirk for old maps.
 *
 * @param p - Prepared beatmap whose `stackHeight` array is mutated in place.
 * @param stackThreshold - Maximum time gap in ms between stacked objects.
 */
function applyLegacyStacking(p: OsuPreparedMap, stackThreshold: number): void {
    const count = p.count;
    const {kind, startTime, endTime, x, y, stackHeight, curves} = p;
    const tmp: Point2D = {x: 0, y: 0};

    for (let i = 0; i < count; i++) {
        const isSlider = kind[i] === OsuObjectKind.Slider;
        if (stackHeight[i] !== 0 && !isSlider)
            continue;

        let currTime = endTime[i];
        let sliderStack = 0;

        // Legacy stacking checks against the single-span curve end (ignoring repeat reversals).
        let farX = x[i];
        let farY = y[i];
        if (isSlider) {
            const curve = curves[i];
            if (curve !== undefined) {
                sampleCurve(curve, 1, tmp);
                farX = Math.fround(x[i] + tmp.x);
                farY = Math.fround(y[i] + tmp.y);
            }
        }

        for (let j = i + 1; j < count; j++) {
            if (startTime[j] - stackThreshold > currTime)
                break;

            if (distance(x[j], y[j], x[i], y[i]) < STACK_DISTANCE) {
                stackHeight[i]++;
                currTime = startTime[j];
            } else if (distance(x[j], y[j], farX, farY) < STACK_DISTANCE) {
                sliderStack++;
                stackHeight[j] -= sliderStack;
                currTime = startTime[j];
            }
        }
    }
}