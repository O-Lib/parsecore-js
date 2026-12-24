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

import type {HasInterval} from "../../../../Interfaces/HitObjects/HasInterval";
import {roundHalfEven} from "../../../../Utils/MathUtils";
import {DeltaTimeNormaliser, IntervalGroupingUtils} from "../../../../Utils/TaikoUtils";
import type {TaikoDifficultyHitObject} from "../TaikoDifficultyHitObject";

/** Contiguous group of {@link TaikoDifficultyHitObject} notes spaced by a consistent rhythm interval. */
export class SameRhythmHitObjectGrouping implements HasInterval {
    private readonly snap_tolerance = IntervalGroupingUtils.margin_of_error;

    /** Ratio of this group's {@link hitObjectInterval} to {@link previous}'s {@link hitObjectInterval}, or `1` when either is undefined. */
    public readonly hitObjectIntervalRatio: number;
    /**
     * Normalized modal interval between consecutive objects in this group in milliseconds
     * (snapped to {@link previous}'s interval within `5` ms tolerance), or `undefined` for single-object groups.
     */
    public readonly hitObjectInterval?: number;
    /**
     * Time elapsed from {@link previous}'s {@link startTime} to this group's {@link startTime} in milliseconds
     * (`0` when within `5` ms tolerance, or `Infinity` for the first group).
     */
    public interval: number = Number.POSITIVE_INFINITY;

    /**
     * Creates a rhythm grouping, normalizing object delta times with {@link DeltaTimeNormaliser.normalise}
     * and rounding the leading interval via half-to-even rounding ({@link roundHalfEven}).
     *
     * @param hitObjects - Contiguous hit objects sharing a consistent rhythm interval.
     * @param previous - Immediately preceding rhythm grouping, if any.
     */
    constructor(
        public readonly hitObjects: TaikoDifficultyHitObject[],
        public readonly previous?: SameRhythmHitObjectGrouping
    ) {
        const normaliseHitObjects = DeltaTimeNormaliser.normalise(
            hitObjects, this.snap_tolerance
        );
        const normalisedHitObjectDeltaTime = hitObjects
            .slice(1)
            .map(h => normaliseHitObjects.get(h) ?? 0);

        const modalDelta = normalisedHitObjectDeltaTime.length > 0
            ? roundHalfEven(normalisedHitObjectDeltaTime[0])
            : 0;

        if (normalisedHitObjectDeltaTime.length > 0) {
            const previousDelta = previous?.hitObjectInterval;
            if (previousDelta !== undefined && Math.abs(modalDelta - previousDelta) <= this.snap_tolerance)
                this.hitObjectInterval = previousDelta;
            else
                this.hitObjectInterval = modalDelta;
        }

        const previousInterval = previous?.hitObjectInterval;
        const currentInterval = this.hitObjectInterval;
        this.hitObjectIntervalRatio = previousInterval !== undefined && currentInterval !== undefined
            ? currentInterval / previousInterval
            : 1;

        if (previous !== undefined) {
            if (Math.abs(this.startTime - previous.startTime) <= this.snap_tolerance)
                this.interval = 0;
            else
                this.interval = this.startTime - previous.startTime;
        }
    }

    /** First hit object in this rhythm grouping. */
    public get firstHitObject(): TaikoDifficultyHitObject {
        return this.hitObjects[0];
    }

    /** Clock-rate-adjusted start time of {@link firstHitObject}, in milliseconds. */
    public get startTime(): number {
        return this.hitObjects[0].startTime;
    }

    /** Time span from the first to the last hit object in this grouping, in milliseconds. */
    public get duration(): number {
        return this.hitObjects.at(-1)!.startTime - this.hitObjects[0].startTime;
    }
}

/** Contiguous sequence of {@link SameRhythmHitObjectGrouping} groups occurring at a consistent group-to-group interval. */
export class SamePatternsGroupedHitObjects {
    /**
     * Creates a pattern grouping from consecutive rhythm groups.
     *
     * @param groups - Rhythm groupings belonging to this pattern group.
     * @param previous - Immediately preceding pattern group, if any.
     */
    constructor(
        public groups: readonly SameRhythmHitObjectGrouping[],
        public previous?: SamePatternsGroupedHitObjects
    ) {
    }

    /** First hit object of the first rhythm grouping in {@link groups}. */
    public get firstHitObject(): TaikoDifficultyHitObject {
        return this.groups[0].firstHitObject;
    }

    /** Flattened list of all hit objects across every rhythm grouping in {@link groups}. */
    public get allHitObjects(): TaikoDifficultyHitObject[] {
        return this.groups.flatMap(h => h.hitObjects);
    }

    /** Representative interval between rhythm groupings in milliseconds (`groups[1].interval` when multiple groups exist, otherwise `groups[0].interval`). */
    public get groupInterval(): number {
        return this.groups.length > 1 ? this.groups[1].interval : this.groups[0].interval;
    }

    /** Ratio of this pattern's {@link groupInterval} to {@link previous}'s {@link groupInterval}, or `1` when {@link previous} is undefined. */
    public get IntervalRatio(): number {
        return this.previous !== undefined
            ? this.groupInterval / this.previous.groupInterval
            : 1;
    }
}