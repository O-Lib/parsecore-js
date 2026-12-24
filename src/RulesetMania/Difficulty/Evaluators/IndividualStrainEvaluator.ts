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
import {definitelyBigger} from "../../../Utils/Precision";
import type {ManiaDifficultyHitObject} from "../ManiaDifficultyHitObject";

/** Evaluates per-column strain added by an osu!mania hit object, rewarding notes played while another column holds an active hold note. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class IndividualStrainEvaluator {
    /**
     * Computes the individual-column strain contribution for a hit object.
     * Returns `2` by default, or `2.5` (`2 * 1.25`) if any column's latest previous object spans strictly across `current`'s start and end times (with 1 ms tolerance).
     *
     * @param current - {@link ManiaDifficultyHitObject} to evaluate.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        const maniaCurrent = current as ManiaDifficultyHitObject
        let holdFactor = 1

        for (const maniaPrevious of maniaCurrent.previousHitObjects) {
            if (maniaPrevious === undefined)
                continue

            if (
                definitelyBigger(maniaPrevious.endTime, maniaCurrent.endTime, 1)
                && definitelyBigger(maniaCurrent.startTime, maniaPrevious.startTime, 1)
            ) {
                holdFactor = 1.25
                break
            }
        }

        return 2 * holdFactor
    }
}