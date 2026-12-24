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

import type {TaikoDifficultyHitObject} from "../TaikoDifficultyHitObject";
import type {AlternatingMonoPattern, MonoStreak, RepeatingHitPatterns} from "./Data";

/** Preprocessed color-pattern hierarchy references and streak position for a {@link TaikoDifficultyHitObject}. */
export class TaikoColourData {
    /** Cached zero-based index of the owning object within {@link monoStreak}, or `-1` before preprocessing. */
    public monoStreakIndex: number = -1

    /**
     * Creates color-pattern metadata for a taiko difficulty hit object.
     *
     * @param monoStreak - Mono-color streak containing the hit object.
     * @param alternatingMonoPattern - Alternating mono pattern containing {@link monoStreak}.
     * @param repeatingHitPattern - Repeating hit pattern group containing {@link alternatingMonoPattern}.
     */
    constructor(
        public monoStreak?: MonoStreak,
        public alternatingMonoPattern?: AlternatingMonoPattern,
        public repeatingHitPattern?: RepeatingHitPatterns
    ) {
    }

    /**
     * Returns the zero-based position of `hitObject` inside {@link monoStreak}, using the cached
     * {@link monoStreakIndex} when it matches and falling back to an array search (or `0` when {@link monoStreak} is unset).
     */
    public getMonoStreakIndex(hitObject: TaikoDifficultyHitObject): number {
        if (!this.monoStreak)
            return 0

        if (this.monoStreak.hitObjects[this.monoStreakIndex] === hitObject)
            return this.monoStreakIndex

        return this.monoStreak.hitObjects.indexOf(hitObject)
    }

    /** Note immediately preceding the start of {@link monoStreak} (the previous color transition), or `undefined` if none exists. */
    public get previousColourChange(): TaikoDifficultyHitObject | undefined {
        return this.monoStreak?.firstHitObject.previousNote(0);
    }

    /** Note immediately following the end of {@link monoStreak} (the next color transition), or `undefined` if none exists. */
    public get nextColourChange(): TaikoDifficultyHitObject | undefined {
        return this.monoStreak?.lastHitObject.nextNote(0);
    }
}