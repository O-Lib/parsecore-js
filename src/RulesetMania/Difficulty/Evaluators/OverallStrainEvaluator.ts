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

import type {DifficultyHitObject} from "../../../Ruleset/Difficulty/DifficultyHitObject";
import {logistic} from "../../../Utils/DiffUtils";
import {definitelyBigger} from "../../../Utils/Precision";
import type {ManiaDifficultyHitObject} from "../ManiaDifficultyHitObject";

/** Evaluates global cross-column strain added by an osu!mania hit object, accounting for overlapping hold notes and staggered releases. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class OverallStrainEvaluator {
    private static readonly release_threshold = 30;

    /**
     * Computes the overall strain contribution for a hit object.
     * Applies a `1.25x` factor when strictly contained inside a previous column's hold note, and adds a logistic release-overlap bonus based on the closest end-time separation when holds overlap asymmetrically.
     *
     * @param current - {@link ManiaDifficultyHitObject} to evaluate.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        const maniaCurrent = current as ManiaDifficultyHitObject;
        const startTime = maniaCurrent.startTime;
        const endTime = maniaCurrent.endTime;

        let isOverlapping = false;
        let closestEndTime = Math.abs(endTime - startTime);
        let holdFactor = 1;
        let holdAddition = 0;

        for (const maniaPrevious of maniaCurrent.previousHitObjects) {
            if (maniaPrevious === undefined)
                continue;

            isOverlapping ||= definitelyBigger(maniaPrevious.endTime, startTime, 1)
                && definitelyBigger(endTime, maniaPrevious.endTime, 1)
                && definitelyBigger(startTime, maniaPrevious.startTime, 1);

            if (
                definitelyBigger(maniaPrevious.endTime, endTime, 1)
                && definitelyBigger(startTime, maniaPrevious.startTime, 1)
            )
                holdFactor = 1.25

            closestEndTime = Math.min(closestEndTime, Math.abs(endTime - maniaPrevious.endTime))
        }

        if (isOverlapping)
            holdAddition = logistic(closestEndTime, OverallStrainEvaluator.release_threshold, 0.27)

        return (1 + holdAddition) * holdFactor
    }
}