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
import {millisecondsToBPM, pow, reverseLerp, smootherstep, smoothstep} from "../../../Utils/DiffUtils";
import {clamp, degreesToRadians} from "../../../Utils/MathUtils";
import {Slider} from "../../Objects/Slider";
import {Spinner} from "../../Objects/Spinner";
import {OsuDifficultyHitObject} from "../OsuDifficultyHitObject";

/** Evaluates short-range cursor agility difficulty based on combined travel/jump distance, note spacing speed, small circles, and high BPM. */
// biome-ignore lint/complexity/noStaticOnlyClass: Organization
export class AgilityEvaluator {
    /**
     * Computes raw agility aim strain for `current`, capped at `1.2x` normalized diameter
     * and scaled by small-circle precision and high-BPM bonuses. Returns `0` for spinners.
     *
     * @param current - Difficulty hit object to evaluate.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        if (current.baseObject instanceof Spinner)
            return 0;

        const distance_cap = OsuDifficultyHitObject.normalised_diameter * 1.2;
        const osuCurrObject = current as OsuDifficultyHitObject;
        const osuPrevObject = current.index > 0
            ? current.previous() as OsuDifficultyHitObject
            : undefined;

        const travelDistance = osuPrevObject?.lazyTravelDistance ?? 0;
        const distance = travelDistance + osuCurrObject.lazyJumpDistance;
        const distanceScaled = Math.min(distance, distance_cap) / distance_cap;

        let agilityDifficulty = distanceScaled * 1000 / osuCurrObject.adjustedDeltaTime;
        agilityDifficulty *= pow(osuCurrObject.smallCircleBonus, 1.5);
        agilityDifficulty *= AgilityEvaluator.highBpmBonus(osuCurrObject.adjustedDeltaTime);

        return agilityDifficulty;
    }

    /** Scales agility difficulty upward for very short inter-note intervals (`ms`). */
    private static highBpmBonus(ms: number): number {
        return 1 / (1 - pow(0.2, ms / 1000));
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
        const osuLastObject = current.previous() as OsuDifficultyHitObject;

        if (current.baseObject instanceof Spinner || current.index <= 1 || osuLastObject.baseObject instanceof Spinner)
            return 0;

        const velocity_change_multiplier = 0.52;
        const osuLastLastObject = current.previous(1) as OsuDifficultyHitObject;

        const currentDistance = withSliderTravelDistance
            ? osuCurrObject.lazyJumpDistance
            : osuCurrObject.jumpDistance;

        const previousDistance = withSliderTravelDistance
            ? osuLastObject.lazyJumpDistance
            : osuLastObject.jumpDistance;

        let currentVelocity = currentDistance / osuCurrObject.adjustedDeltaTime;

        if (osuLastObject.baseObject instanceof Slider && withSliderTravelDistance) {
            const sliderDistance = osuLastObject.lazyTravelDistance + osuCurrObject.lazyJumpDistance;
            currentVelocity = Math.max(currentVelocity, sliderDistance / osuCurrObject.adjustedDeltaTime);
        }

        const previousVelocity = previousDistance / osuLastObject.adjustedDeltaTime;

        let flowDifficulty = currentVelocity;
        flowDifficulty *= Math.sqrt(osuCurrObject.smallCircleBonus);
        flowDifficulty *= 1 + Math.min(
            0.25,
            pow(
                (
                    Math.max(osuCurrObject.adjustedDeltaTime, osuLastObject.adjustedDeltaTime) -
                    Math.min(osuCurrObject.adjustedDeltaTime, osuLastObject.adjustedDeltaTime)
                ) / 50,
                4
            )
        );

        if (osuCurrObject.angle !== undefined && osuLastObject.angle !== undefined) {
            const angleDifference = Math.abs(osuCurrObject.angle - osuLastObject.angle);
            const angleDifferenceAdjusted = Math.sin(angleDifference / 2) * 180;
            const angularVelocity = angleDifferenceAdjusted / (osuCurrObject.adjustedDeltaTime * 0.1);

            flowDifficulty *= 0.8 + Math.sqrt(angularVelocity / 270);
        }

        let overlappedNotesWeight = 1;
        if (current.index > 2) {
            const o1 = FlowAimEvaluator.calculateOverlapFactor(osuCurrObject, osuLastObject);
            const o2 = FlowAimEvaluator.calculateOverlapFactor(osuCurrObject, osuLastLastObject);
            const o3 = FlowAimEvaluator.calculateOverlapFactor(osuLastObject, osuLastLastObject);

            overlappedNotesWeight = 1 - o1 * o2 * o3;
        }

        if (osuCurrObject.angle !== undefined)
            flowDifficulty += currentVelocity * SnapAimEvaluator.calcAngleAcuteness(osuCurrObject.angle) * overlappedNotesWeight;

        if (Math.max(previousVelocity, currentVelocity) !== 0) {
            if (withSliderTravelDistance)
                currentVelocity = currentDistance / osuCurrObject.adjustedDeltaTime;

            const distRatio = smoothstep(
                Math.abs(previousVelocity - currentVelocity) / Math.max(previousVelocity, currentVelocity),
                0,
                1
            );
            const overlapVelocityBuff = Math.min(
                OsuDifficultyHitObject.normalised_diameter * 1.25 / Math.min(osuCurrObject.adjustedDeltaTime, osuLastObject.adjustedDeltaTime),
                Math.abs(previousVelocity - currentVelocity)
            );

            flowDifficulty += overlapVelocityBuff * distRatio * overlappedNotesWeight * velocity_change_multiplier;
        }

        if (osuCurrObject.baseObject instanceof Slider && withSliderTravelDistance)
            flowDifficulty += osuCurrObject.travelDistance / osuCurrObject.travelTime;

        flowDifficulty = pow(flowDifficulty, 1.45);
        return flowDifficulty * smootherstep(currentDistance, 0, OsuDifficultyHitObject.normalised_radius);
    }

    /** Computes a `[0, 1]` overlap factor between two objects based on how closely their stacked positions fall within one circle radius. */
    private static calculateOverlapFactor(first: OsuDifficultyHitObject, second: OsuDifficultyHitObject): number {
        const firstBase = first.baseObject;
        const secondBase = second.baseObject;
        const objectRadius = firstBase.radius;
        const distance = firstBase.stackedPosition.distance(secondBase.stackedPosition);

        return clamp(1 - pow(Math.max(distance - objectRadius, 0) / objectRadius, 2), 0, 1);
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

        if (current.baseObject instanceof Spinner || current.index <= 1 || osuLastObject.baseObject instanceof Spinner)
            return 0;

        const wide_angle_multiplier = 9.67;
        const acute_angle_multiplier = 2.41;
        const slider_multiplier = 1.5;
        const velocity_change_multiplier = 0.9;
        const wiggle_multiplier = 1.02;
        const radius = OsuDifficultyHitObject.normalised_radius;
        const diameter = OsuDifficultyHitObject.normalised_diameter;

        const osuLast2Object = current.previous(2) as OsuDifficultyHitObject;
        const currentDistance = withSliderTravelDistance
            ? osuCurrObject.lazyJumpDistance
            : osuCurrObject.jumpDistance;

        let currentVelocity = currentDistance / osuCurrObject.adjustedDeltaTime;

        if (osuLastObject.baseObject instanceof Slider && withSliderTravelDistance) {
            const sliderDistance = osuLastObject.lazyTravelDistance + osuCurrObject.lazyJumpDistance;
            currentVelocity = Math.max(currentVelocity, sliderDistance / osuCurrObject.adjustedDeltaTime);
        }

        const previousDistance = withSliderTravelDistance
            ? osuLastObject.lazyJumpDistance
            : osuLastObject.jumpDistance;

        const previousVelocity = previousDistance / osuLastObject.adjustedDeltaTime;

        let snapDifficulty = currentVelocity;
        snapDifficulty *= SnapAimEvaluator.vectorAngleRepetition(osuCurrObject, osuLastObject);

        if (osuCurrObject.angle !== undefined && osuLastObject.angle !== undefined) {
            const currentAngle = osuCurrObject.angle;
            const lastAngle = osuLastObject.angle;
            const velocityInfluence = Math.min(currentVelocity, previousVelocity);
            const minAdjustedDeltaTime = Math.min(
                osuCurrObject.adjustedDeltaTime, osuLastObject.adjustedDeltaTime
            );
            const maxAdjustedDeltaTime = Math.max(
                osuCurrObject.adjustedDeltaTime, osuLastObject.adjustedDeltaTime
            );

            let acuteAngleBonus = 0;
            if (
                maxAdjustedDeltaTime < 1.25 * minAdjustedDeltaTime
            ) {
                acuteAngleBonus = SnapAimEvaluator.calcAngleAcuteness(currentAngle);
                acuteAngleBonus *= 0.08 + 0.92 *
                    (1 - Math.min(acuteAngleBonus, pow(SnapAimEvaluator.calcAngleAcuteness(lastAngle), 3)));

                acuteAngleBonus *= velocityInfluence *
                    smootherstep(millisecondsToBPM(osuCurrObject.adjustedDeltaTime, 2), 300, 400) *
                    smootherstep(currentDistance, 0, diameter * 2);
            }

            let wideAngleBonus = SnapAimEvaluator.calcAngleWideness(currentAngle);
            wideAngleBonus *= 0.25 + 0.75 *
                (1 - Math.min(wideAngleBonus, pow(SnapAimEvaluator.calcAngleWideness(lastAngle), 3)));

            const wide_angle_time_scale = 1.45;

            let wideAngleCurrentVelocity = currentDistance / pow(
                osuCurrObject.adjustedDeltaTime, wide_angle_time_scale
            );
            const wideAnglePreviousVelocity = previousDistance / pow(
                osuLastObject.adjustedDeltaTime, wide_angle_time_scale
            );

            if (osuLastObject.baseObject instanceof Slider && withSliderTravelDistance) {
                const sliderDistance = osuLastObject.lazyTravelDistance + osuCurrObject.lazyJumpDistance;
                wideAngleCurrentVelocity = Math.max(
                    wideAngleCurrentVelocity,
                    sliderDistance / pow(osuCurrObject.adjustedDeltaTime, wide_angle_time_scale)
                );
            }

            wideAngleBonus *= Math.min(wideAngleCurrentVelocity, wideAnglePreviousVelocity);

            if (osuLast2Object !== undefined) {
                const lastBaseObject = osuLastObject.baseObject;
                const last2BaseObject = osuLast2Object.baseObject;

                const distance = last2BaseObject.stackedPosition.subtract(lastBaseObject.stackedPosition).length;
                if (distance < 1)
                    wideAngleBonus *= 1 - 0.55 * (1 - distance);
            }

            snapDifficulty += Math.max(acuteAngleBonus * acute_angle_multiplier, wideAngleBonus * wide_angle_multiplier);
            const wiggleBonus = velocityInfluence *
                smootherstep(currentDistance, radius, diameter) *
                pow(reverseLerp(currentDistance, diameter * 3, diameter), 1.8) *
                smootherstep(currentAngle, degreesToRadians(110), degreesToRadians(60)) *
                smootherstep(previousDistance, radius, diameter) *
                pow(reverseLerp(previousDistance, diameter * 3, diameter), 1.8) *
                smootherstep(lastAngle, degreesToRadians(110), degreesToRadians(60));

            snapDifficulty += wiggleBonus * wiggle_multiplier;
        }

        if (Math.max(previousVelocity, currentVelocity) !== 0) {
            if (withSliderTravelDistance)
                currentVelocity = currentDistance / osuCurrObject.adjustedDeltaTime;

            const distRatio = smoothstep(
                Math.abs(previousVelocity - currentVelocity) / Math.max(previousVelocity, currentVelocity),
                0,
                1
            );
            const overlapVelocityBuff = Math.min(
                diameter * 1.25 / Math.min(osuCurrObject.adjustedDeltaTime, osuLastObject.adjustedDeltaTime),
                Math.abs(previousVelocity - currentVelocity)
            );
            const minAdjustedDeltaTime = Math.min(
                osuCurrObject.adjustedDeltaTime, osuLastObject.adjustedDeltaTime
            );
            const maxAdjustedDeltaTime = Math.max(
                osuCurrObject.adjustedDeltaTime, osuLastObject.adjustedDeltaTime
            );

            let velocityChangeBonus = overlapVelocityBuff * distRatio;
            velocityChangeBonus *= pow(minAdjustedDeltaTime / maxAdjustedDeltaTime, 2);
            snapDifficulty += velocityChangeBonus * velocity_change_multiplier;
        }

        if (osuCurrObject.baseObject instanceof Slider && withSliderTravelDistance) {
            const sliderBonus = osuCurrObject.travelDistance / osuCurrObject.travelTime;
            snapDifficulty += (sliderBonus < 1 ? sliderBonus : pow(sliderBonus, 0.75)) * slider_multiplier;
        }

        snapDifficulty *= osuCurrObject.smallCircleBonus;
        snapDifficulty *= SnapAimEvaluator.highBpmBonus(osuCurrObject.adjustedDeltaTime);

        return snapDifficulty;
    }

    /**
     * Maps a turn angle in radians to `[0, 1]` acuteness via smoothstep from `140°` (`0`) down to `40°` (`1`).
     *
     * @param angle - Turn angle in radians.
     */
    public static calcAngleAcuteness(angle: number): number {
        return smoothstep(angle, degreesToRadians(140), degreesToRadians(40));
    }

    /** Computes a multiplicative attenuation factor for repetitive constant-angle jump patterns across up to six recent notes at matching rhythm. */
    private static vectorAngleRepetition(current: OsuDifficultyHitObject, previous: OsuDifficultyHitObject): number {
        if (current.angle === undefined || previous.angle === undefined)
            return 1;

        const note_limit = 6;
        const maximum_repetition_nerf = 0.15;
        const maximum_vector_influence = 0.5;

        let constantAngleCount = 0;

        for (let index = 0; index < note_limit; index++) {
            const previousObject = current.previous(index) as OsuDifficultyHitObject;

            if (previousObject === undefined)
                break;

            const minAdjustedDeltaTime = Math.min(current.adjustedDeltaTime, previousObject.adjustedDeltaTime);
            const maxAdjustedDeltaTime = Math.max(current.adjustedDeltaTime, previousObject.adjustedDeltaTime);

            if (maxAdjustedDeltaTime > 1.1 * minAdjustedDeltaTime)
                break;

            if (previousObject.normalisedVectorAngle !== undefined && current.normalisedVectorAngle !== undefined) {
                const angleDifference = Math.abs(
                    current.normalisedVectorAngle - previousObject.normalisedVectorAngle
                );
                constantAngleCount += Math.cos(8 * Math.min(degreesToRadians(11.25), angleDifference));
            }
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
            SnapAimEvaluator.calcAngleAcuteness(lastAngle) *
            angleDifferenceAdjusted;

        return pow(baseNerf + (1 - baseNerf) * vectorRepetition * maximum_vector_influence * stackFactor, 2);
    }

    /** Maps a turn angle in radians to `[0, 1]` wideness via smoothstep from `40°` (`0`) up to `140°` (`1`). */
    private static calcAngleWideness(angle: number): number {
        return smoothstep(angle, degreesToRadians(40), degreesToRadians(140));
    }

    /** Scales snap aim difficulty upward for very short inter-note intervals (`ms`). */
    private static highBpmBonus(ms: number) {
        return 1 / (1 - pow(0.03, pow(ms / 1000, 0.65)));
    }
}