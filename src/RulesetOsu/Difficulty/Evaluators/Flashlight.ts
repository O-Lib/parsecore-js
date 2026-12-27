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
import type {Mod} from "../../../Ruleset/Mods/Mod";
import {logistic, pow, reverseLerp} from "../../../Utils/DiffUtils";
import {degreesToRadians} from "../../../Utils/MathUtils.ts";
import {OsuModHidden} from "../../Mods/OsuModHidden";
import {Slider} from "../../Objects/Slider";
import {Spinner} from "../../Objects/Spinner";
import type {OsuDifficultyHitObject} from "../OsuDifficultyHitObject";

/** Evaluates per-object Flashlight memorization and sight-reading difficulty across a sliding window of preceding objects. */
// biome-ignore lint/complexity/noStaticOnlyClass: Organization
export class FlashlightEvaluator {
    private static readonly flashlight_radius = 75;

    /**
     * Computes raw Flashlight difficulty for `current` by accumulating distance-per-time strain over up to
     * ten preceding objects weighted by stack leniency and opacity, then applying small-distance attenuation,
     * Hidden bonus, repeated-angle reduction, and slider travel complexity. Returns `0` for spinners.
     *
     * @param current - Difficulty hit object to evaluate.
     * @param mods - Active mods checked for {@link OsuModHidden} behavior.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject, mods: readonly Mod[]): number {
        if (current.baseObject instanceof Spinner)
            return 0;

        const max_opacity_bonus = 0.4;
        const hidden_bonus = 1.2;

        const osuCurrent = current as OsuDifficultyHitObject;
        const osuHitObject = osuCurrent.baseObject;
        const osuStackedPosition = osuHitObject.stackedPosition;
        const scalingFactor = 52 / osuHitObject.radius;
        const hasHidden = mods.some(m => m instanceof OsuModHidden);
        const hidden = mods.some(m => m instanceof OsuModHidden && m.ranked);

        let smallDistNerf = 1;
        let cumulativeStrainTime = 0;
        let flashlightDifficulty = 0;
        let lastObject = osuCurrent;
        let angleRepeatCount = 0;

        for (let i = 0; i < Math.min(current.index, 10); i++) {
            const currentObject = current.previous(i) as OsuDifficultyHitObject;
            const currentHitObject = currentObject.baseObject;
            cumulativeStrainTime += lastObject.adjustedDeltaTime;

            const jumpDistance = osuStackedPosition
                .subtract(currentHitObject.stackedEndPosition)
                .length;

            if (i === 0)
                smallDistNerf = Math.min(1, jumpDistance / FlashlightEvaluator.flashlight_radius);

            const stackNerf = Math.min(1, currentObject.lazyJumpDistance / scalingFactor / 25);

            const opacityBonus = 1 + max_opacity_bonus *
                (1 - osuCurrent.opacityAt(currentHitObject.startTime, hidden));

            flashlightDifficulty += stackNerf * opacityBonus * scalingFactor * jumpDistance / cumulativeStrainTime;

            if (currentObject.angle !== undefined && osuCurrent.angle !== undefined) {
                const angleDifference = Math.abs(currentObject.angle - osuCurrent.angle);
                angleRepeatCount += reverseLerp(angleDifference, degreesToRadians(2), 0) *
                    Math.max(1 - 0.1 * i, 0);
            }

            lastObject = currentObject;
        }

        flashlightDifficulty = pow(smallDistNerf * flashlightDifficulty, 2);
        flashlightDifficulty *= FlashlightEvaluator.calculateRepeatedAngleNerf(angleRepeatCount);

        if (hasHidden)
            flashlightDifficulty *= hidden_bonus;

        if (osuCurrent.baseObject instanceof Slider)
            flashlightDifficulty += FlashlightEvaluator.calculateSliderBonus(osuCurrent, scalingFactor);

        return flashlightDifficulty;
    }

    private static calculateRepeatedAngleNerf(angleRepeatCount: number): number {
        const min_angle_multiplier = 0.2;

        return min_angle_multiplier + (1 - min_angle_multiplier) / (angleRepeatCount + 1)
    }

    private static calculateSliderBonus(current: OsuDifficultyHitObject, scalingFactor: number): number {
        const slider_multiplier = 2.5
        const repeat_nerf = 0.1

        const slider = current.baseObject as Slider
        const pixelTravelDistance = current.lazyTravelDistance / scalingFactor / (slider.repeatCount + 1)
        let sliderBonus = pow(current.lazyTravelDistance, 0.8) *
            logistic(slider.velocity * current.clockRate, 1.2, 10)

        sliderBonus *= Math.min(1, pixelTravelDistance / (FlashlightEvaluator.flashlight_radius + 75))

        if (slider.path.distance > 0)
            sliderBonus *= Math.min(1, 2 * pixelTravelDistance / slider.path.distance)

        if (slider.repeatCount > 0)
            sliderBonus /= repeat_nerf * slider.repeatCount + 1

        return sliderBonus * slider_multiplier
    }
}