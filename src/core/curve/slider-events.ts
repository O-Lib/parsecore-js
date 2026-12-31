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

import {clamp} from "../math";

/** Legacy osu! slider tail leniency offset in milliseconds (matches `SliderEventGenerator.TAIL_LENIENCY`). */
export const TAIL_LENIENCY = -36;
/** Hard cap on effective slider path length in osu!px to bound tick generation on malformed maps. */
const MAX_SLIDER_LENGTH = 100000;
/** Most nested objects a whole beatmap may expand to; far above real maps, but low enough to keep memory bounded. */
const MAX_NESTED_OBJECTS = 2_000_000;

/**
 * Discriminator for nested events emitted along a slider by {@link visitSliderMilestones}.
 */
export const MilestoneKind = {
    /** Slider start circle at `startTime` (`pathProgress = 0`). */
    Head: 0,
    /** Intermediate scoring tick spaced along each span. */
    Tick: 1,
    /** Span reversal point between consecutive slider spans. */
    Repeat: 2,
    /** Legacy osu! tail judgment tick placed up to 36 ms before the slider end. */
    LegacyLastTick: 3,
    /** Final slider end at `startTime + spanCount * spanDuration`. */
    Tail: 4
} as const;
/** Numeric union of all {@link MilestoneKind} values. */
export type MilestoneKind = (typeof MilestoneKind)[keyof typeof MilestoneKind]

/**
 * Visitor callback invoked for each generated slider milestone.
 *
 * @param kind - Event kind discriminator.
 * @param spanIndex - Zero-based index of the span containing this milestone.
 * @param spanStartTime - Start timestamp of the containing span in milliseconds.
 * @param time - Event timestamp in milliseconds.
 * @param pathProgress - Normalized position along the forward curve (`0..1`), even on reversed spans.
 */
export type MileStoneVisitor = (
    kind: MilestoneKind,
    spanIndex: number,
    spanStartTime: number,
    time: number,
    pathProgress: number
) => void

/**
 * Rejects beatmaps that expand to far more nested objects than any real map, such as sliders with thousands
 * of repeats and thousands of ticks on each of them.
 *
 * @param count - Nested objects created for the beatmap so far.
 * @throws {RangeError} If `count` is above `MAX_NESTED_OBJECTS`.
 */
export function assertNestedLimit(count: number): void {
    if (count > MAX_NESTED_OBJECTS)
        throw new RangeError(`This beatmap has more than ${MAX_NESTED_OBJECTS} nested objects and can't be rated.`);
}

/** Reusable scratch buffer for reversing tick order on odd (reversed) spans without heap allocation. */
let tickProgressScratch = new Float64Array(64);

/**
 * Generates and visits all nested events for a slider (`Head`, per-span `Tick`s and `Repeat`s,
 * `LegacyLastTick`, and `Tail`), matching osu! C# `SliderEventGenerator.Generate`.
 *
 * @param startTime - Slider start timestamp in milliseconds.
 * @param spanDuration - Duration of a single span in milliseconds.
 * @param velocity - Slider travel speed in osu!px per millisecond.
 * @param rawTickDistance - Distance between ticks in osu!px before clamping to `[0, length]`.
 * @param totalDistance - Single-span slider length in osu!px (capped at `MAX_SLIDER_LENGTH`).
 * @param spanCount - Total number of spans (`repeats + 1`).
 * @param visit - Callback invoked for each milestone in osu! C# generation order.
 */
export function visitSliderMilestones(
    startTime: number,
    spanDuration: number,
    velocity: number,
    rawTickDistance: number,
    totalDistance: number,
    spanCount: number,
    visit: MileStoneVisitor
): void {
    const length = Math.min(MAX_SLIDER_LENGTH, totalDistance);
    // Ticks within 10 ms of a span's endpoint are omitted so they never coincide with repeats or tails.
    const minDistanceFromEnd = velocity * 10;
    const tickDistance = clamp(rawTickDistance, 0, length);

    visit(MilestoneKind.Head, 0, startTime, startTime, 0);

    // Emit ticks and repeats for every span; odd spans traverse the curve backward in time.
    for (let span = 0; span < spanCount; span++) {
        const spanStartTime = startTime + span * spanDuration;
        const reversed = (span & 1) === 1;

        if (tickDistance !== 0) {
            const cutoff = length - minDistanceFromEnd;

            if (!reversed) {
                for (let d = tickDistance; d <= length; d += tickDistance) {
                    if (d >= cutoff)
                        break;

                    const pathProgress = d / length;
                    visit(
                        MilestoneKind.Tick,
                        span,
                        spanStartTime,
                        spanStartTime + pathProgress * spanDuration,
                        pathProgress
                    );
                }
            } else {
                // Collect forward curve fractions first, then emit in reverse so timestamps stay chronological.
                let count = 0;
                for (let d = tickDistance; d <= length; d += tickDistance) {
                    if (d >= cutoff)
                        break;

                    if (count === tickProgressScratch.length) {
                        const grown = new Float64Array(count << 1);
                        grown.set(tickProgressScratch);
                        tickProgressScratch = grown;
                    }

                    tickProgressScratch[count++] = d / length;
                }

                for (let i = count - 1; i >= 0; i--) {
                    const pathProgress = tickProgressScratch[i];
                    const timeProgress = 1 - pathProgress;

                    visit(
                        MilestoneKind.Tick,
                        span,
                        spanStartTime,
                        spanStartTime + timeProgress * spanDuration,
                        pathProgress
                    );
                }
            }
        }

        if (span < spanCount - 1)
            visit(
                MilestoneKind.Repeat,
                span,
                spanStartTime,
                spanStartTime + spanDuration,
                (span + 1) & 1
            );
    }

    // Legacy last tick sits 36 ms before the slider end, clamped to never precede the slider midpoint.
    const totalDuration = spanCount * spanDuration;
    const finalSpan = spanCount - 1;
    const finalSpanStart = startTime + finalSpan * spanDuration;
    const legacyLastTickTime = Math.max(
        startTime + totalDuration / 2,
        finalSpanStart + spanDuration + TAIL_LENIENCY
    );

    let legacyLastTickProgress = (legacyLastTickTime - finalSpanStart) / spanDuration;
    // Invert path progress when the final span runs in reverse (even spanCount).
    if ((spanCount & 1) === 0)
        legacyLastTickProgress = 1 - legacyLastTickProgress;

    visit(
        MilestoneKind.LegacyLastTick,
        finalSpan,
        finalSpanStart,
        legacyLastTickTime,
        legacyLastTickProgress
    );
    visit(
        MilestoneKind.Tail,
        finalSpan,
        finalSpanStart,
        startTime + totalDuration,
        spanCount & 1
    );
}
