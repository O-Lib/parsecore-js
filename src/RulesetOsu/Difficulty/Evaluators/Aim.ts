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
import {calculateAngleAcuteness, calculateAngleWideness} from "../../../Utils/AngleUtils.ts";
import {toF32} from "../../../Utils/ConvertNumber.ts";
import {pow, reverseLerp, smootherstep, smoothstep} from "../../../Utils/DiffUtils";
import {clamp, degreesToRadians} from "../../../Utils/MathUtils";
import {Slider} from "../../Objects/Slider";
import {Spinner} from "../../Objects/Spinner";
import {OsuDifficultyHitObject} from "../OsuDifficultyHitObject";

/** Evaluates short-range cursor agility difficulty based on combined travel/jump distance, note spacing speed, small circles, and high BPM. */
// biome-ignore lint/complexity/noStaticOnlyClass: Organization
export class AgilityEvaluator {
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        if (current.baseObject instanceof Spinner)
            return 0;

        const previous_delta_influence = 0.5;

        const osuCurrObject = current as OsuDifficultyHitObject;
        const osuPrevObject = current.previous() as OsuDifficultyHitObject;

        const currentDelta = Math.max(osuCurrObject.adjustedDeltaTime, osuCurrObject.hitWindowGreat);

        let previousDelta = 0;
        if (osuPrevObject !== undefined)
            previousDelta = osuPrevObject.adjustedDeltaTime * reverseLerp(
                osuPrevObject.lazyJumpDistance, OsuDifficultyHitObject.normalised_radius, 0
            );

        const combinedDelta = currentDelta + previousDelta * previous_delta_influence;
        const angleSwitchingBonus = AgilityEvaluator.calculateAngleSwitchingBonus(osuCurrObject, osuPrevObject);

        let agilityDifficulty = (1 + angleSwitchingBonus) * 20000000 / pow(combinedDelta, 3.3);
        agilityDifficulty += osuCurrObject.smallCircleBonus * 5;

        return agilityDifficulty;
    }

    private static calculateAngleSwitchingBonus(
        current: OsuDifficultyHitObject, previous?: OsuDifficultyHitObject
    ): number {
        const angle_switching_bonus = 0.8;

        if (current.angle === undefined || previous?.angle === undefined)
            return 0;

        const acutenessDifference = 1 - Math.min(
            calculateAngleAcuteness(current.angle),
            pow(calculateAngleAcuteness(previous.angle), 3)
        );
        const rhythmDifferencePenalty = pow(
            Math.min(
                current.adjustedDeltaTime, previous.adjustedDeltaTime) / Math.max(
                current.adjustedDeltaTime, previous.adjustedDeltaTime
            ),
            3
        );

        return acutenessDifference *
            rhythmDifferencePenalty *
            reverseLerp(
                previous.lazyJumpDistance,
                OsuDifficultyHitObject.normalised_radius,
                OsuDifficultyHitObject.normalised_diameter
            ) *
            angle_switching_bonus;
    }
}

/** Evaluates continuous stream/flow aim difficulty from cursor velocity, angular velocity, note overlap, and velocity transitions. */
// biome-ignore lint/complexity/noStaticOnlyClass: Organization
export class FlowAimEvaluator {
    /**
     * Computes flow aim difficulty for `current`, incorporating rhythm-change bonuses, angular velocity,
     * acute-angle and velocity-change buffs weighted by note overlap, optional slider travel speed, and distance gating.
     * Returns `0` for spinners or the first two objects.
     *
     * @param current - Difficulty hit object to evaluate.
     * @param withSliderTravelDistance - Whether to use lazy slider-adjusted distances and include slider travel speed.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject, withSliderTravelDistance: boolean): number {
        const osuCurrObject = current as OsuDifficultyHitObject;
        const osuNextObject = current.next() as OsuDifficultyHitObject;
        const osuLastObject = current.previous() as OsuDifficultyHitObject;
        const osuLastLastObject = current.previous(1) as OsuDifficultyHitObject;

        if (current.baseObject instanceof Spinner || osuLastObject === undefined || osuLastLastObject === undefined)
            return 0;

        const currentDistance = withSliderTravelDistance
            ? osuCurrObject.lazyJumpDistance
            : osuCurrObject.jumpDistance;

        const previousDistance = withSliderTravelDistance
            ? osuLastObject.lazyJumpDistance
            : osuLastObject.jumpDistance;

        const currentVelocity = FlowAimEvaluator.calculateVelocity(
            osuCurrObject,
            osuLastObject,
            currentDistance,
            withSliderTravelDistance
        );

        const previousVelocity = previousDistance / osuLastObject.adjustedDeltaTime;

        let flowDifficulty = currentVelocity;
        flowDifficulty *= FlowAimEvaluator.calculateRhythmChangeBonus(osuCurrObject, osuLastObject);
        flowDifficulty *= FlowAimEvaluator.calculateAngularVelocityBonus(osuCurrObject, osuLastObject);
        flowDifficulty += FlowAimEvaluator.calculateAcuteAngleBonus(
            osuCurrObject,
            osuLastObject,
            osuLastLastObject,
            osuNextObject,
            currentVelocity,
            previousVelocity,
            withSliderTravelDistance
        );
        flowDifficulty += FlowAimEvaluator.calculateVelocityChangeBonus(
            osuCurrObject,
            osuLastObject,
            currentVelocity,
            previousVelocity,
            currentDistance,
            FlowAimEvaluator.calculateOverlapWeight(osuCurrObject, osuLastObject, osuLastLastObject),
            withSliderTravelDistance
        );

        if (osuCurrObject.baseObject instanceof Slider && withSliderTravelDistance)
            flowDifficulty += FlowAimEvaluator.calculateSliderBonus(osuCurrObject);

        flowDifficulty = pow(flowDifficulty, 1.32);
        flowDifficulty += osuCurrObject.smallCircleBonus * 0.9;

        return flowDifficulty * smootherstep(currentDistance, 0, OsuDifficultyHitObject.normalised_radius);
    }

    private static calculateVelocity(
        current: OsuDifficultyHitObject, previous: OsuDifficultyHitObject,
        currentDistance: number, withSliderTravelDistance: boolean
    ): number {
        let currentVelocity = currentDistance / current.adjustedDeltaTime;

        if (previous.baseObject instanceof Slider && withSliderTravelDistance) {
            const sliderDistance = previous.lazyTravelDistance + current.lazyJumpDistance;
            currentVelocity = Math.max(currentVelocity, sliderDistance / current.adjustedDeltaTime);
        }

        return currentVelocity;
    }

    private static calculateRhythmChangeBonus(
        current: OsuDifficultyHitObject, previous: OsuDifficultyHitObject
    ): number {
        const maximum_rhythm_change_bonus = 0.1;

        const bonus = pow(
            (
                Math.max(current.adjustedDeltaTime, previous.adjustedDeltaTime) -
                Math.min(current.adjustedDeltaTime, previous.adjustedDeltaTime)
            ) / 50,
            4
        );

        return 1 + Math.min(maximum_rhythm_change_bonus, bonus);
    }

    private static calculateAngularVelocityBonus(
        current: OsuDifficultyHitObject, previous: OsuDifficultyHitObject
    ): number {
        if (current.angle === undefined || previous.angle === undefined)
            return 1;

        const angleDifference = Math.abs(current.angle - previous.angle);
        const angleDifferenceAdjusted = Math.sin(angleDifference / 2) * 180;
        const angularVelocity = angleDifferenceAdjusted / (current.adjustedDeltaTime * 0.1);

        return 0.8 + Math.sqrt(angularVelocity / 270);
    }

    private static calculateAcuteAngleBonus(
        current: OsuDifficultyHitObject,
        previous: OsuDifficultyHitObject,
        lastLast: OsuDifficultyHitObject,
        next: OsuDifficultyHitObject | undefined,
        currentVelocity: number,
        previousVelocity: number,
        withSliderTravelDistance: boolean
    ): number {
        if (current.angle === undefined || next?.angle === undefined)
            return 0;

        const acute_angle_multiplier = 0.92;

        const nextDistance = withSliderTravelDistance ? next.lazyJumpDistance : next.jumpDistance;
        const nextVelocity = FlowAimEvaluator.calculateVelocity(
            next, current, nextDistance, withSliderTravelDistance
        );
        const currentAcuteness = calculateAngleAcuteness(current.angle);
        const nextAcuteness = calculateAngleAcuteness(next.angle);

        let acuteness: number = nextAcuteness;
        let overlapWeight: number = FlowAimEvaluator.calculateOverlapWeight(next, current, previous);
        let velocity: number = Math.min(nextVelocity, currentVelocity);

        if (currentAcuteness < nextAcuteness) {
            acuteness = currentAcuteness;
            overlapWeight = FlowAimEvaluator.calculateOverlapWeight(current, previous, lastLast);
            velocity = Math.min(previousVelocity, currentVelocity);
        }

        return velocity * acuteness * overlapWeight * acute_angle_multiplier;
    }

    private static calculateVelocityChangeBonus(
        current: OsuDifficultyHitObject,
        previous: OsuDifficultyHitObject,
        currentVelocity: number,
        previousVelocity: number,
        currentDistance: number,
        overlappedNotesWeight: number,
        withSliderTravelDistance: boolean
    ): number {
        if (Math.max(previousVelocity, currentVelocity) === 0)
            return 0;

        const velocity_change_multiplier = 2.1;
        const velocity_distance_cap = OsuDifficultyHitObject.normalised_diameter * 1.1;

        if (withSliderTravelDistance)
            currentVelocity = currentDistance / current.adjustedDeltaTime;

        currentVelocity = Math.min(currentVelocity, velocity_distance_cap / current.adjustedDeltaTime);
        previousVelocity = Math.min(previousVelocity, velocity_distance_cap / previous.adjustedDeltaTime);

        const distRatio = smoothstep(
            Math.abs(previousVelocity - currentVelocity) / Math.max(previousVelocity, currentVelocity), 0, 1
        );

        let velocityChangeBonus = Math.abs(previousVelocity - currentVelocity) * distRatio;
        velocityChangeBonus *= pow(
            Math.min(current.adjustedDeltaTime, previous.adjustedDeltaTime) /
            Math.max(current.adjustedDeltaTime, previous.adjustedDeltaTime),
            3
        );

        return velocityChangeBonus * overlappedNotesWeight * velocity_change_multiplier;
    }

    private static calculateOverlapWeight(
        current: OsuDifficultyHitObject, previous: OsuDifficultyHitObject, lastLast: OsuDifficultyHitObject
    ): number {
        const o1 = FlowAimEvaluator.calculateOverlapFactor(current, previous);
        const o2 = FlowAimEvaluator.calculateOverlapFactor(current, lastLast);
        const o3 = FlowAimEvaluator.calculateOverlapFactor(previous, lastLast);

        return 1 - pow((o1 + o2 + o3) / 3, 2);
    }

    /** Computes a `[0, 1]` overlap factor between two objects based on how closely their stacked positions fall within one circle radius. */
    private static calculateOverlapFactor(first: OsuDifficultyHitObject, second: OsuDifficultyHitObject): number {
        const firstBase = first.baseObject;
        const secondBase = second.baseObject;
        const objectRadius = firstBase.radius;
        const distance = firstBase.stackedPosition.distance(secondBase.stackedPosition);

        return clamp(1 - pow(Math.max(distance - objectRadius, 0) / objectRadius, 2), 0, 1);
    }

    private static calculateSliderBonus(current: OsuDifficultyHitObject): number {
        const sliderMultiplier = 1;

        const slider = current.baseObject as Slider;
        const adjustedTravelDistance = current.lazyTravelDistance * Math.max(
            1, pow(slider.repeatCount, 0.3)
        );
        const sliderBonus = adjustedTravelDistance / current.lazyTravelTime;

        return sliderBonus * sliderMultiplier;
    }
}

/** Evaluates discrete jump/snap aim difficulty from velocity, acute/wide angle changes, wiggle patterns, velocity changes, and angle repetition. */
// biome-ignore lint/complexity/noStaticOnlyClass: Organization
export class SnapAimEvaluator {
    /**
     * Computes snap aim difficulty for `current`, combining base jump velocity with vector-repetition attenuation,
     * acute-angle, wide-angle, wiggle, velocity-change, slider-travel, small-circle, and high-BPM modifiers.
     * Returns `0` for spinners or the first two objects.
     *
     * @param current - Difficulty hit object to evaluate.
     * @param withSliderTravelDistance - Whether to use lazy slider-adjusted distances and add slider travel bonus.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject, withSliderTravelDistance: boolean): number {
        const osuCurrObject = current as OsuDifficultyHitObject;
        const osuLastObject = current.previous() as OsuDifficultyHitObject;

        if (current.baseObject instanceof Spinner || osuLastObject === undefined)
            return 0;

        const currentDistance = withSliderTravelDistance
            ? osuCurrObject.lazyJumpDistance
            : osuCurrObject.jumpDistance;

        const currentVelocity = SnapAimEvaluator.calculateCurrentVelocity(
            osuCurrObject, osuLastObject, currentDistance, withSliderTravelDistance
        );
        const previousDistance = withSliderTravelDistance
            ? osuLastObject.lazyJumpDistance
            : osuLastObject.jumpDistance;

        const previousVelocity = previousDistance / osuLastObject.adjustedDeltaTime;

        let snapDifficulty = currentVelocity;
        snapDifficulty *= SnapAimEvaluator.vectorAngleRepetition(osuCurrObject, osuLastObject);
        snapDifficulty += SnapAimEvaluator.calculateWideAngleBonus(
            osuCurrObject, osuLastObject, currentDistance, previousDistance, withSliderTravelDistance
        );
        snapDifficulty += SnapAimEvaluator.calculateVelocityChangeBonus(
            osuCurrObject, osuLastObject, currentDistance, currentVelocity, previousVelocity, withSliderTravelDistance
        );

        if (osuCurrObject.baseObject instanceof Slider && withSliderTravelDistance) {
            snapDifficulty += SnapAimEvaluator.calculateSliderBonus(osuCurrObject);
        }

        snapDifficulty += osuCurrObject.smallCircleBonus * 2.3;
        snapDifficulty *= SnapAimEvaluator.highBpmBonus(osuCurrObject.adjustedDeltaTime);

        return snapDifficulty;
    }

    private static calculateCurrentVelocity(
        current: OsuDifficultyHitObject, previous: OsuDifficultyHitObject,
        currentDistance: number, withSliderTravelDistance: boolean
    ): number {
        let currentVelocity = currentDistance / current.adjustedDeltaTime;

        if (previous.baseObject instanceof Slider && withSliderTravelDistance) {
            const sliderDistance = previous.lazyTravelDistance + current.lazyJumpDistance;
            currentVelocity = Math.max(currentVelocity, sliderDistance / current.adjustedDeltaTime);
        }

        return currentVelocity;
    }

    /** Computes a multiplicative attenuation factor for repetitive constant-angle jump patterns across up to six recent notes at matching rhythm. */
    private static vectorAngleRepetition(current: OsuDifficultyHitObject, previous: OsuDifficultyHitObject): number {
        if (
            current.angle === undefined
            || previous.angle === undefined
            || previous.baseObject instanceof Spinner
            || previous.previous()?.baseObject instanceof Spinner
        )
            return 1;

        const note_limit = 6;
        const maximum_repetition_nerf = 0.18;
        const maximum_vector_influence = 0.5;

        let constantAngleCount = 0;

        for (let index = 0; index < note_limit; index++) {
            const previousObject = current.previous(index) as OsuDifficultyHitObject;

            if (previousObject === undefined || previousObject.baseObject instanceof Spinner)
                break;

            const minAdjustedDeltaTime = Math.min(current.adjustedDeltaTime, previousObject.adjustedDeltaTime);
            const maxAdjustedDeltaTime = Math.max(current.adjustedDeltaTime, previousObject.adjustedDeltaTime);

            if (maxAdjustedDeltaTime > 1.1 * minAdjustedDeltaTime)
                break;

            if (previousObject.normalisedVectorAngle === undefined || current.normalisedVectorAngle === undefined)
                continue;

            const angleDifference = Math.abs(
                current.normalisedVectorAngle - previousObject.normalisedVectorAngle
            );
            constantAngleCount += Math.cos(8 * Math.min(degreesToRadians(11.25), angleDifference));
        }

        const vectorRepetition = pow(Math.min(0.5 / constantAngleCount, 1), 2);
        const stackFactor = smootherstep(
            current.lazyJumpDistance, 0, OsuDifficultyHitObject.normalised_diameter
        );
        const currentAngle = current.angle;
        const lastAngle = previous.angle;
        const angleDifferenceAdjusted = Math.cos(
            2 * Math.min(degreesToRadians(45), Math.abs(currentAngle - lastAngle) * stackFactor)
        );
        const baseNerf = 1 - maximum_repetition_nerf *
            reverseLerp(lastAngle, degreesToRadians(180), degreesToRadians(0)) *
            angleDifferenceAdjusted;

        return pow(baseNerf + (1 - baseNerf) * vectorRepetition * maximum_vector_influence * stackFactor, 2);
    }

    private static calculateWideAngleBonus(
        current: OsuDifficultyHitObject, previous: OsuDifficultyHitObject,
        currentDistance: number, previousDistance: number, withSliderTravelDistance: boolean
    ): number {
        if (current.angle === undefined || previous.angle === undefined)
            return 0;

        const wide_angle_multiplier = 2.1;
        const wide_angle_time_scale = 1.2;

        let wideAngleBonus = calculateAngleWideness(current.angle);
        wideAngleBonus *= 0.25 + 0.75 * (
            1 - Math.min(wideAngleBonus, pow(calculateAngleWideness(previous.angle), 3))
        );

        let currentRescaledVelocity = currentDistance / pow(current.adjustedDeltaTime, wide_angle_time_scale);
        const previousRescaledVelocity = previousDistance / pow(previous.adjustedDeltaTime, wide_angle_time_scale);

        if (previous.baseObject instanceof Slider && withSliderTravelDistance) {
            const sliderDistance = previous.lazyTravelDistance + current.lazyJumpDistance;
            currentRescaledVelocity = Math.max(currentRescaledVelocity, sliderDistance
                / pow(current.adjustedDeltaTime, wide_angle_time_scale));
        }

        wideAngleBonus *= Math.min(currentRescaledVelocity, previousRescaledVelocity);

        const osuLast2Object = current.previous(2) as OsuDifficultyHitObject;
        if (osuLast2Object !== undefined) {
            const lastBaseObject = previous.baseObject;
            const last2BaseObject = osuLast2Object.baseObject;

            const scalingFactor = toF32(OsuDifficultyHitObject.normalised_radius / toF32(lastBaseObject.radius));
            const distance = toF32(
                last2BaseObject.stackedPosition.subtract(lastBaseObject.stackedPosition).length * scalingFactor
            );

            if (distance < OsuDifficultyHitObject.normalised_radius) {
                const wide_angle_object_repetition_nerf = 0.55;

                wideAngleBonus *= 1 - wide_angle_object_repetition_nerf *
                    smootherstep(distance, OsuDifficultyHitObject.normalised_radius, 0) *
                    reverseLerp(
                        current.lazyJumpDistance,
                        OsuDifficultyHitObject.normalised_radius,
                        OsuDifficultyHitObject.normalised_diameter * 1.5
                    );
            }
        }

        return wideAngleBonus * wide_angle_multiplier;
    }

    private static calculateVelocityChangeBonus(
        current: OsuDifficultyHitObject, previous: OsuDifficultyHitObject,
        currentDistance: number, currentVelocity: number, previousVelocity: number, withSliderTravelDistance: boolean
    ): number {
        if (Math.max(previousVelocity, currentVelocity) === 0)
            return 0;

        const velocity_change_multiplier = 0.8;

        if (withSliderTravelDistance)
            currentVelocity = currentDistance / current.adjustedDeltaTime;

        currentVelocity = Math.max(
            currentVelocity, OsuDifficultyHitObject.normalised_diameter / current.adjustedDeltaTime
        );
        previousVelocity = Math.max(
            previousVelocity, OsuDifficultyHitObject.normalised_diameter / previous.adjustedDeltaTime
        );

        const distRatio = smoothstep(
            Math.abs(previousVelocity - currentVelocity) / Math.max(previousVelocity, currentVelocity), 0, 1
        );
        const overlapVelocityBuff = Math.min(
            OsuDifficultyHitObject.normalised_diameter * 1.25
            / Math.min(current.adjustedDeltaTime, previous.adjustedDeltaTime),
            Math.abs(previousVelocity - currentVelocity)
        );
        let velocityChangeBonus = overlapVelocityBuff * distRatio;
        velocityChangeBonus *= pow(
            Math.min(current.adjustedDeltaTime, previous.adjustedDeltaTime)
            / Math.max(current.adjustedDeltaTime, previous.adjustedDeltaTime),
            3
        );

        return velocityChangeBonus * velocity_change_multiplier;
    }

    private static calculateSliderBonus(current: OsuDifficultyHitObject): number {
        const slider_multiplier = 1.3;

        const slider = current.baseObject as Slider;
        const adjustedTravelDistance = current.lazyTravelDistance * Math.max(
            1, pow(slider.repeatCount, 0.3)
        );
        const sliderBonus = adjustedTravelDistance / current.lazyTravelTime;
        const rescaledSliderBonus = sliderBonus < 1 ? sliderBonus : pow(sliderBonus, 0.75);

        return rescaledSliderBonus * slider_multiplier;
    }

    /** Scales snap aim difficulty upward for very short inter-note intervals (`ms`). */
    private static highBpmBonus(ms: number) {
        return 1 / (1 - pow(0.03, pow(ms / 1000, 0.6)));
    }
}

// biome-ignore lint/complexity/noStaticOnlyClass: Organization
export class SpinnerEvaluator {
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        if (!(current.baseObject instanceof Spinner))
            return 0;

        const spinner = current.baseObject;
        const duration = spinner.duration / 1000;
        const rps = spinner.spinsRequired / duration;

        return rps / duration;
    }
}