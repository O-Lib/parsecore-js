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
import type {SamePatternsGroupedHitObjects, SameRhythmHitObjectGrouping} from "./Data";

/** Rhythm ratio and preprocessed grouping references for a {@link TaikoDifficultyHitObject}. */
export class TaikoRhythmData {
    private readonly common_ratios = [
        1,
        2,
        1 / 2,
        3,
        1 / 3,
        3 / 2,
        2 / 3,
        5 / 4,
        4 / 5
    ];

    /**
     * Ratio of `current.deltaTime` to its immediate predecessor's `deltaTime`, snapped to the nearest common musical ratio
     * (`1`, `2`, `1/2`, `3`, `1/3`, `3/2`, `2/3`, `5/4`, `4/5`), or `1` if no predecessor exists.
     */
    public readonly ratio: number;
    /** Same-rhythm hit object grouping containing this note, assigned during rhythm preprocessing. */
    public sameRhythmGroupedHitObjects?: SameRhythmHitObjectGrouping;
    /** Higher-level pattern grouping containing this note, assigned during rhythm preprocessing. */
    public samePatternsGroupedHitObjects?: SamePatternsGroupedHitObjects;

    /**
     * Initializes rhythm metadata for `current`, snapping its delta-time ratio against its immediate predecessor.
     *
     * @param current - Taiko difficulty hit object whose rhythm data is being initialized.
     */
    constructor(current: TaikoDifficultyHitObject) {
        const previous = current.previous();
        if (previous === undefined) {
            this.ratio = 1;
            return;
        }

        const actualRatio = current.deltaTime / previous.deltaTime;

        let closestRatio = this.common_ratios[0]
        let minDifference = Math.abs(closestRatio - actualRatio)

        for (let i = 1; i < this.common_ratios.length; i++) {
            const difference = Math.abs(this.common_ratios[i] - actualRatio)

            if (difference < minDifference) {
                minDifference = difference
                closestRatio = this.common_ratios[i]
            }
        }

        this.ratio = closestRatio;
    }
}