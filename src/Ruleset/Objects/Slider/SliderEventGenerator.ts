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

import {SliderEventType} from "../../../Enums/SliderEventType";
import {clamp} from "../../../Utils/MathUtils";

/** Legacy slider tail leniency offset in milliseconds, placing the final judgement tick earlier than the visual tail. */
export const TAIL_LENIENCY = -36;

/**
 * Generates the ordered sequence of {@link SliderEvent} milestones (head, ticks, repeats,
 * legacy last tick, and tail) for a slider.
 * Caps path length at `100000` osu!pixels and omits ticks within `velocity * 10` of a span end.
 *
 * @param startTime - Slider start timestamp, in milliseconds.
 * @param spanDuration - Duration of a single slider span, in milliseconds.
 * @param velocity - Slider travel speed, in osu!pixels per millisecond.
 * @param tickDistance - Distance between consecutive slider ticks, in osu!pixels (`0` disables ticks).
 * @param totalDistance - Length of one slider span, in osu!pixels.
 * @param spanCount - Total number of forward and reverse passes (`repeatCount + 1`).
 */
export function generateSliderEvent(
    startTime: number,
    spanDuration: number,
    velocity: number,
    tickDistance: number,
    totalDistance: number,
    spanCount: number
): SliderEvent[] {
    const sliderEvent: SliderEvent[] = [];

    const max_length = 100000;
    const length = Math.min(max_length, totalDistance);
    const minDistanceFromEnd = velocity * 10;

    tickDistance = clamp(tickDistance, 0, length);
    sliderEvent.push(new SliderEvent(
        SliderEventType.Head,
        0,
        startTime,
        startTime,
        0
    ));

    for (let span = 0; span < spanCount; span++) {
        const spanStartTime = startTime + span * spanDuration;
        const reversed = span % 2 === 1;

        if (tickDistance !== 0) {
            const ticks = generateTicks(
                span, spanStartTime, spanDuration, reversed, length, tickDistance, minDistanceFromEnd
            );

            if (reversed)
                ticks.reverse();

            for (const event of ticks)
                sliderEvent.push(event);
        }

        if (span < spanCount - 1)
            sliderEvent.push(new SliderEvent(
                SliderEventType.Repeat,
                span,
                startTime + span * spanDuration,
                spanStartTime + spanDuration,
                (span + 1) % 2
            ));
    }

    const totalDuration = spanCount * spanDuration;
    const finalSpanIndex = spanCount - 1;
    const finalSpanStartTime = startTime + finalSpanIndex * spanDuration;
    const legacyLastTickTime = Math.max(
        startTime + totalDuration / 2, (finalSpanStartTime + spanDuration) + TAIL_LENIENCY
    );
    let legacyLastTickProgress = (legacyLastTickTime - finalSpanStartTime) / spanDuration;

    if (spanCount % 2 === 0)
        legacyLastTickProgress = 1 - legacyLastTickProgress;

    sliderEvent.push(new SliderEvent(
        SliderEventType.LegacyLastTick,
        finalSpanIndex,
        finalSpanStartTime,
        legacyLastTickTime,
        legacyLastTickProgress
    ));
    sliderEvent.push(new SliderEvent(
        SliderEventType.Tail,
        finalSpanIndex,
        startTime + (spanCount - 1) * spanDuration,
        startTime + totalDuration,
        spanCount % 2
    ));

    return sliderEvent;
}

/** Generates tick events along a single slider span, stopping before `length - minDistanceFromEnd`. */
function generateTicks(
    spanIndex: number,
    spanStartTime: number,
    spanDuration: number,
    reversed: boolean,
    length: number,
    tickDistance: number,
    minDistanceFromEnd: number
): SliderEvent[] {
    const sliderEvent: SliderEvent[] = [];

    for (let d = tickDistance; d <= length; d += tickDistance) {
        if (d >= length - minDistanceFromEnd)
            break;

        const pathProgress = d / length;
        const timeProgress = reversed ? 1 - pathProgress : pathProgress;

        sliderEvent.push(new SliderEvent(
            SliderEventType.Tick,
            spanIndex,
            spanStartTime,
            spanStartTime + timeProgress * spanDuration,
            pathProgress
        ));
    }

    return sliderEvent;
}

/** Timing and path-progress milestone generated along a slider by {@link generateSliderEvent}. */
export class SliderEvent {
    /**
     * Creates a slider event descriptor.
     *
     * @param type - Kind of slider milestone (head, tick, repeat, legacy last tick, or tail).
     * @param spanIndex - Zero-based index of the span containing this event.
     * @param spanStartTime - Start timestamp of the containing span, in milliseconds.
     * @param time - Exact timestamp of this event on the beatmap timeline, in milliseconds.
     * @param pathProgress - Normalized position along the slider path in `[0, 1]`.
     */
    constructor(
        public type: SliderEventType,
        public spanIndex: number,
        public spanStartTime: number,
        public time: number,
        public pathProgress: number
    ) {
    }
}