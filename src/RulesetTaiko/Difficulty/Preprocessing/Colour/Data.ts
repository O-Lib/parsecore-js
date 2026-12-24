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

import type {HitType} from "../../../../Enums/HitType";
import {Hit} from "../../../Objects/Hit";
import type {TaikoDifficultyHitObject} from "../TaikoDifficultyHitObject";

/** Contiguous run of osu!taiko hit objects sharing the same drum color (center or rim). */
export class MonoStreak {
    /** Zero-based position of this streak within its parent {@link AlternatingMonoPattern}. */
    public index: number = 0;
    /** Parent alternating mono pattern containing this streak. */
    public parent!: AlternatingMonoPattern;
    /** Ordered hit objects belonging to this mono-color streak. */
    public hitObjects: TaikoDifficultyHitObject[] = [];

    /** First hit object in this streak. */
    public get firstHitObject(): TaikoDifficultyHitObject {
        return this.hitObjects[0];
    }

    /** Last hit object in this streak. */
    public get lastHitObject(): TaikoDifficultyHitObject {
        return this.hitObjects.at(-1)!;
    }

    /** Drum {@link HitType} of {@link firstHitObject}, or `undefined` if it is not a {@link Hit}. */
    public get hitType(): HitType | undefined {
        if (!(this.firstHitObject.baseObject instanceof Hit))
            return undefined;

        return this.firstHitObject.baseObject.type;
    }

    /** Number of consecutive hit objects in this streak. */
    public get runLength(): number {
        return this.hitObjects.length;
    }
}

/** Contiguous sequence of {@link MonoStreak} runs that all share the same {@link MonoStreak.runLength}. */
export class AlternatingMonoPattern {
    /** Zero-based position of this pattern within its parent {@link RepeatingHitPatterns}. */
    public index: number = 0;
    /** Parent repeating hit pattern group containing this pattern. */
    public parent!: RepeatingHitPatterns;
    /** Mono-color streaks of equal length making up this pattern. */
    public readonly monoStreaks: MonoStreak[] = [];

    /** First hit object of the first streak in this pattern. */
    public get firstHitObject(): TaikoDifficultyHitObject {
        return this.monoStreaks[0].firstHitObject;
    }

    /**
     * Checks whether this pattern is an exact repetition of `other`, matching mono streak length,
     * streak count, and starting {@link HitType}.
     */
    public isRepetitionOf(other: AlternatingMonoPattern): boolean {
        return this.hasIdenticalMonoLength(other)
            && other.monoStreaks.length === this.monoStreaks.length
            && other.monoStreaks[0].hitType === this.monoStreaks[0].hitType;
    }

    /** Checks whether this pattern's first mono streak has the same {@link MonoStreak.runLength} as `other`'s. */
    public hasIdenticalMonoLength(other: AlternatingMonoPattern): boolean {
        return other.monoStreaks[0].runLength === this.monoStreaks[0].runLength;
    }
}

/**
 * Group of {@link AlternatingMonoPattern} entries (either a single pattern or coupled repeating patterns)
 * tracking how recently an equivalent pattern occurred.
 */
export class RepeatingHitPatterns {
    private readonly max_repetition_interval = 16;

    /** Alternating mono patterns grouped into this repeating pattern unit. */
    public readonly alternatingMonoPatterns: AlternatingMonoPattern[] = [];
    /**
     * Distance in preceding {@link RepeatingHitPatterns} nodes to the nearest matching repetition,
     * or `17` when no match exists within the 16-pattern lookback window.
     */
    public repetitionInterval: number = this.max_repetition_interval + 1;

    /**
     * Creates a repeating hit pattern node linked to the preceding pattern.
     *
     * @param previous - Immediately preceding {@link RepeatingHitPatterns} node, if any.
     */
    constructor(
        public readonly previous?: RepeatingHitPatterns
    ) {
    }

    /** First hit object of the first alternating mono pattern in this group. */
    public get firstHitObject(): TaikoDifficultyHitObject {
        return this.alternatingMonoPatterns[0].firstHitObject;
    }

    /**
     * Walks backward through {@link previous} up to `16` steps to locate the nearest matching pattern
     * and stores the distance in {@link repetitionInterval} (or `17` if no match is found).
     */
    public findRepetitionInterval(): void {
        if (this.previous === undefined) {
            this.repetitionInterval = this.max_repetition_interval + 1;
            return;
        }

        let other: RepeatingHitPatterns | undefined = this.previous;
        let interval = 1;

        while (interval < this.max_repetition_interval) {
            if (this.isRepetitionOf(other)) {
                this.repetitionInterval = Math.min(interval, this.max_repetition_interval);
                return;
            }

            other = other.previous;
            if (other === undefined)
                break;

            ++interval;
        }

        this.repetitionInterval = this.max_repetition_interval + 1;
    }

    /**
     * Checks whether `other` matches this group's alternating pattern count and shares identical
     * mono streak lengths across up to the first two patterns.
     */
    private isRepetitionOf(other: RepeatingHitPatterns): boolean {
        if (this.alternatingMonoPatterns.length !== other.alternatingMonoPatterns.length)
            return false;

        for (let i = 0; i < Math.min(this.alternatingMonoPatterns.length, 2); i++) {
            if (!this.alternatingMonoPatterns[i].hasIdenticalMonoLength(other.alternatingMonoPatterns[i]))
                return false;
        }

        return true;
    }
}