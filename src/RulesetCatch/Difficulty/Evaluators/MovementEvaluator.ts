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
import {clamp} from "../../../Utils/MathUtils.ts";
import {almostEquals, almostEqualsF32} from "../../../Utils/Precision.ts";
import {CatchDifficultyHitObject} from "../Preprocessing/CatchDifficultyHitObject.ts";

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
    public static evaluateDifficultyOf(current: DifficultyHitObject, circleSize: number): number {
        const catchCurrent = current as CatchDifficultyHitObject;
        const catchPrevious = current.previous() as CatchDifficultyHitObject;
        const catchLastLast = current.previous(1) as CatchDifficultyHitObject;

        const clockRate = catchCurrent.clockRate;
        const weightedStrainTime = catchCurrent.strainTime + 16 / clockRate;
        const sqrtStrain = Math.sqrt(weightedStrainTime);

        let distanceAddition = pow(Math.abs(catchCurrent.distanceMoved), 1.3) / 510;

        if (Math.abs(catchCurrent.distanceMoved) > 0.1) {
            if (
                catchPrevious !== undefined
                && Math.abs(catchPrevious.distanceMoved) > 0.1
                && catchCurrent.movementDirection !== catchPrevious.movementDirection
            ) {
                const bonusFactor = toF32(Math.min(50, Math.abs(catchCurrent.distanceMoved)) / 50);
                const antiFlowFactor = Math.max(
                    toF32(Math.min(70, Math.abs(catchPrevious.distanceMoved)) / 70),
                    0.38
                );

                distanceAddition += MovementEvaluator.direction_change_bonus
                    / Math.sqrt(catchPrevious.strainTime + 16 / clockRate)
                    * bonusFactor
                    * antiFlowFactor
                    * Math.max(1 - pow(weightedStrainTime / 1000, 3), 0);
            }

            distanceAddition += 12.5 * Math.min(
                Math.abs(catchCurrent.distanceMoved),
                CatchDifficultyHitObject.normalized_half_catcher_width * 2
            ) / (CatchDifficultyHitObject.normalized_half_catcher_width * 6) / sqrtStrain;
        }

        if (catchPrevious !== undefined)
            distanceAddition *= MovementEvaluator.calculateRepetitiveSpacingPenalty(catchCurrent, catchPrevious);

        distanceAddition *= MovementEvaluator.calculateLinearSpacingPenalty(catchCurrent);
        distanceAddition *= MovementEvaluator.calculateEdgeDashBonus(catchCurrent, catchPrevious, circleSize);

        if (
            catchPrevious !== undefined && catchLastLast !== undefined
            && Math.abs(catchCurrent.distance) <= CatchDifficultyHitObject.normalized_half_catcher_width * 2
            && almostEqualsF32(catchCurrent.distance, -catchPrevious.distance)
            && almostEqualsF32(catchPrevious.distance, -catchLastLast.distance)
            && almostEquals(catchCurrent.strainTime, catchPrevious.strainTime)
            && almostEquals(catchPrevious.strainTime, catchLastLast.strainTime)
        )
            distanceAddition = 0;

        return distanceAddition / weightedStrainTime;
    }

    private static calculateRepetitiveSpacingPenalty(
        current: CatchDifficultyHitObject, previous: CatchDifficultyHitObject
    ): number {
        const repetitive_spacing_cutoff = 0.15;
        const full_repetitive_spacing_penalty_cutoff = 0.05;
        const repetitive_timing_cutoff = 0.1;
        const repetitive_spacing_power = 0.9;

        const currentFlow = current.flow;
        const lastFlow = previous.flow;

        if (!currentFlow.isFirst(current))
            return 1;

        let repetitiveSpacingWeight = 0;

        for (let i = 0; i < Math.min(lastFlow.index, 8); i++) {
            const previousFlow = lastFlow.previous(i);
            if (previousFlow === undefined || previousFlow.distanceMoved === 0)
                continue;

            const lastSpacing = Math.abs(lastFlow.distanceMoved / lastFlow.strainTime);
            const previousSpacing = Math.abs(previousFlow.distanceMoved / previousFlow.strainTime);

            let relativeDifference = Math.abs(lastSpacing / previousSpacing - 1);
            relativeDifference = Math.max(0, relativeDifference - full_repetitive_spacing_penalty_cutoff);

            let relativeTimeDifference = Math.abs(lastFlow.strainTime / previousFlow.strainTime - 1);
            relativeTimeDifference = 5 * clamp(relativeTimeDifference, 0, repetitive_timing_cutoff);

            if (relativeDifference > repetitive_spacing_cutoff)
                continue;

            repetitiveSpacingWeight += (1 - relativeDifference / repetitive_spacing_cutoff)
                * (1 - relativeTimeDifference) * pow(repetitive_spacing_power, i);
        }

        return pow(current.lastObject.hyperDash ? 0.95 : 0.93, repetitiveSpacingWeight);
    }

    private static calculateLinearSpacingPenalty(current: CatchDifficultyHitObject): number {
        let linearSpacingCount = 0;
        for (let i = 0; i < Math.min(current.index, 10); i++) {
            const previousCatch = current.previous(i) as CatchDifficultyHitObject;

            if (
                current.movementDirection !== previousCatch.movementDirection
                || current.distanceMoved === 0
                || previousCatch.distanceMoved === 0
            )
                break;

            const currentSpacing = Math.abs(current.distanceMoved / current.strainTime);
            const previousSpacing = Math.abs(previousCatch.distanceMoved / previousCatch.strainTime);
            const relativeDifference = Math.abs(currentSpacing / previousSpacing - 1);

            if (relativeDifference > 0.05)
                break;

            linearSpacingCount++;
        }

        return pow(0.5, linearSpacingCount);
    }

    private static calculateEdgeDashBonus(
        current: CatchDifficultyHitObject, previous: CatchDifficultyHitObject | undefined, circleSize: number
    ): number {
        if (current.lastObject.distanceToHyperDash > 30 || current.lastObject.hyperDash)
            return 1;

        let edgeDashMultiplier = 2.9 + 0.1 * pow(circleSize, 0.8);

        if (previous?.lastObject.hyperDash)
            edgeDashMultiplier *= 1.3;

        if (previous !== undefined && current.movementDirection === previous.movementDirection)
            edgeDashMultiplier *= 0.75;

        return 1 + edgeDashMultiplier * toF32(30 - current.lastObject.distanceToHyperDash) / 30;
    }
}