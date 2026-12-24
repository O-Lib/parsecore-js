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
import {toF32} from "../../../Utils/ConvertNumber";
import {pow} from "../../../Utils/DiffUtils";
import {CatchDifficultyHitObject} from "../CatchDifficultyHitObject";

/** Evaluates per-object movement strain for osu!catch difficulty calculation. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class MovementEvaluator {
    private static readonly direction_change_bonus = 21;

    /**
     * Computes raw movement strain for a {@link CatchDifficultyHitObject} from its simulated catcher
     * displacement, applying direction-change bonuses, linear-spacing stream damping, near-hyperdash
     * edge-dash bonuses, and back-and-forth oscillation suppression before dividing by weighted strain time.
     *
     * @param current - Difficulty hit object to evaluate (expected to be a {@link CatchDifficultyHitObject}).
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        const catchCurrent = current as CatchDifficultyHitObject;
        const catchPrevious = current.previous() as CatchDifficultyHitObject;
        const catchLastLast = current.previous(1) as CatchDifficultyHitObject;

        const catcherSpeedMultiplier = catchCurrent.clockRate;
        const weightedStrainTime = catchCurrent.strainTime + 13 + 3 / catcherSpeedMultiplier;
        const sqrtStrain = Math.sqrt(weightedStrainTime);

        let distanceAddition = pow(Math.abs(catchCurrent.distanceMoved), 1.3) / 510;
        let edgeDashBonus = 0;

        if (Math.abs(catchCurrent.distanceMoved) > 0.1) {
            if (
                current.index >= 1
                && Math.abs(catchPrevious.distanceMoved) > 0.1
                && Math.sign(catchCurrent.distanceMoved) !== Math.sign(catchPrevious.distanceMoved)
            ) {
                const bonusFactor = toF32(Math.min(50, Math.abs(catchCurrent.distanceMoved)) / 50);
                const antiFlowFactor = Math.max(
                    toF32(Math.min(70, Math.abs(catchPrevious.distanceMoved)) / 70),
                    0.38
                );

                distanceAddition += MovementEvaluator.direction_change_bonus / Math.sqrt(catchPrevious.strainTime + 16)
                    * bonusFactor
                    * antiFlowFactor
                    * Math.max(1 - pow(weightedStrainTime / 1000, 3), 0);
            }

            distanceAddition += 12.5 * Math.min(
                Math.abs(catchCurrent.distanceMoved),
                CatchDifficultyHitObject.normalized_half_catcher_width * 2
            ) / (CatchDifficultyHitObject.normalized_half_catcher_width * 6) / sqrtStrain;
        }

        let linearSpacingCount = 0;
        for (let i = 0; i < Math.min(catchCurrent.index, 10); i++) {
            const previousCatch = catchCurrent.previous(i) as CatchDifficultyHitObject;

            if (
                Math.sign(catchCurrent.distanceMoved) !== Math.sign(previousCatch.distanceMoved)
                || catchCurrent.distanceMoved === 0
                || previousCatch.distanceMoved === 0
            )
                break;

            const currentSpacing = Math.abs(catchCurrent.distanceMoved / catchCurrent.strainTime);
            const previousSpacing = Math.abs(previousCatch.distanceMoved / previousCatch.strainTime);
            const relativeDifference = Math.abs(currentSpacing / previousSpacing - 1);

            if (relativeDifference > 0.05)
                break;

            linearSpacingCount++;
        }

        distanceAddition *= pow(0.7, linearSpacingCount);

        if (catchCurrent.lastObject.distanceToHyperDash <= 20) {
            if (!catchCurrent.lastObject.hyperDash)
                edgeDashBonus += 5.7;

            distanceAddition *= 1 + edgeDashBonus *
                toF32(toF32(20 - catchCurrent.lastObject.distanceToHyperDash) / 20) *
                pow(Math.min(catchCurrent.strainTime * catcherSpeedMultiplier, 265) / 265, 1.5);
        }

        if (
            current.index >= 2
            && Math.abs(catchCurrent.exactDistanceMoved) <= CatchDifficultyHitObject.normalized_half_catcher_width * 2
            && catchCurrent.exactDistanceMoved === -catchPrevious.exactDistanceMoved
            && catchPrevious.exactDistanceMoved === -catchLastLast.exactDistanceMoved
            && catchCurrent.strainTime === catchPrevious.strainTime
            && catchPrevious.strainTime === catchLastLast.strainTime
        )
            distanceAddition = 0;

        return distanceAddition / weightedStrainTime;
    }
}