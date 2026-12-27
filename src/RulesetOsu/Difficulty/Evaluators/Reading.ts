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
import {norm, pow, reverseLerp, smootherstep} from "../../../Utils/DiffUtils";
import {clamp, degreesToRadians, lerp} from "../../../Utils/MathUtils";
import {Spinner} from "../../Objects/Spinner";
import {OsuDifficultyHitObject} from "../OsuDifficultyHitObject";

/** Evaluates osu!standard visual reading difficulty from note density, approach preempt speed, Hidden fade-out, and angle predictability. */
// biome-ignore lint/complexity/noStaticOnlyClass: Organization
export class ReadingEvaluator {
    private static readonly reading_window_size = 3000;
    private static readonly distance_influence_threshold = OsuDifficultyHitObject.normalised_diameter * 1.5;

    /**
     * Computes reading difficulty for `current` by combining preempt, visual note-density, and optional Hidden
     * components via an L1.5 norm and applying a high-BPM multiplier. Returns `0` for spinners or the first object.
     *
     * @param current - Difficulty hit object to evaluate.
     * @param hidden - Whether Hidden object fade-out (excluding approach-circle-only Hidden) is active.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject, hidden: boolean): number {
        if (current.baseObject instanceof Spinner)
            return 0;

        const currentObject = current as OsuDifficultyHitObject;
        const nextObject = current.next() as OsuDifficultyHitObject;
        const velocity = Math.max(1, currentObject.jumpDistance / currentObject.adjustedDeltaTime);

        const currVisibleObjectDensity = ReadingEvaluator.retrieveCurrentVisibleObjectDensity(currentObject);
        const pastObjectDifficultyInfluence = ReadingEvaluator.getPastObjectDifficultyInfluence(currentObject);
        const constantAngleNerfFactor = ReadingEvaluator.getConstantAngleNerfFactor(currentObject);

        let noteDensityDifficulty = ReadingEvaluator.calculateDensityDifficulty(
            velocity, constantAngleNerfFactor, pastObjectDifficultyInfluence, currVisibleObjectDensity, nextObject
        );
        noteDensityDifficulty *= ReadingEvaluator.highBpmBonus(currentObject.adjustedDeltaTime);

        let hiddenDifficulty = hidden
            ? ReadingEvaluator.calculateHiddenDifficulty(
                currentObject, pastObjectDifficultyInfluence, currVisibleObjectDensity, velocity, constantAngleNerfFactor
            )
            : 0;
        hiddenDifficulty *= ReadingEvaluator.highBpmBonus(currentObject.adjustedDeltaTime);

        const preemptDifficulty = ReadingEvaluator.calculatePreemptDifficulty(
            currentObject, constantAngleNerfFactor
        );

        return norm(1.5, preemptDifficulty, hiddenDifficulty, noteDensityDifficulty);
    }

    /** Sums opacity- and time-decay-weighted future objects within the reading window that are already visible at `current.startTime`. */
    private static retrieveCurrentVisibleObjectDensity(current: OsuDifficultyHitObject): number {
        let visibleObjectCount = 0;
        let hitObject = current.next() as OsuDifficultyHitObject;

        while (hitObject !== undefined) {
            if (
                hitObject.startTime - current.startTime > ReadingEvaluator.reading_window_size
                || current.startTime < hitObject.startTime - hitObject.preempt
            )
                break;

            const timeBetweenCurrAndLoopObject = hitObject.startTime - current.startTime;
            const timeNerfFactor = ReadingEvaluator.getTimeNerfFactor(timeBetweenCurrAndLoopObject);

            visibleObjectCount += hitObject.opacityAt(current.baseObject.startTime, false) * timeNerfFactor;
            hitObject = hitObject.next() as OsuDifficultyHitObject;
        }

        return visibleObjectCount;
    }

    /** Accumulates reading influence from previously visible objects based on `current`'s opacity at their hit times, jump distance, and time decay. */
    private static getPastObjectDifficultyInfluence(current: OsuDifficultyHitObject): number {
        let pastObjectDifficultyInfluence = 0;

        for (const loopObject of ReadingEvaluator.retrievePastVisibleObjects(current)) {
            let loopDifficulty = current.opacityAt(loopObject.baseObject.startTime, false);
            loopDifficulty *= smootherstep(loopObject.lazyJumpDistance, 15, ReadingEvaluator.distance_influence_threshold);

            const timeBetweenCurrAndLoopObject = current.startTime - loopObject.startTime;
            const timeNerfFactor = ReadingEvaluator.getTimeNerfFactor(timeBetweenCurrAndLoopObject);

            loopDifficulty *= timeNerfFactor;
            pastObjectDifficultyInfluence += loopDifficulty;
        }

        return pastObjectDifficultyInfluence;
    }

    /** Linearly decays visual influence from `1` to `0` as `deltaTime` moves from half to full reading window duration. */
    private static getTimeNerfFactor(deltaTime: number): number {
        return clamp(2 - deltaTime / (ReadingEvaluator.reading_window_size / 2), 0, 1);
    }

    /** Collects earlier difficulty objects within the reading window that occur after `current` begins appearing. */
    private static retrievePastVisibleObjects(current: OsuDifficultyHitObject): OsuDifficultyHitObject[] {
        const diffObjects: OsuDifficultyHitObject[] = [];

        for (let i = 0; i < current.index; i++) {
            const hitObject = current.previous(i) as OsuDifficultyHitObject;
            if (hitObject === undefined
                || current.startTime - hitObject.startTime > ReadingEvaluator.reading_window_size
                || hitObject.startTime < current.startTime - current.preempt
            )
                break;

            diffObjects.push(hitObject);
        }

        return diffObjects;
    }

    /** Computes a `[0.2, 1]` attenuation factor for predictable constant-angle or alternating-angle patterns over the preceding two seconds. */
    private static getConstantAngleNerfFactor(current: OsuDifficultyHitObject): number {
        const minimum_angle_relevancy_time = 2000;
        const maximum_angle_relevancy_time = 200;

        let constantAngleCount = 0;
        let index = 0;
        let currentTimeGap = 0;
        let loopObjectPrev0 = current;
        let loopObjectPrev1: OsuDifficultyHitObject | undefined;
        let loopObjectPrev2: OsuDifficultyHitObject | undefined;

        while (currentTimeGap < minimum_angle_relevancy_time) {
            const loopObject = current.previous(index) as OsuDifficultyHitObject;
            if (loopObject === undefined)
                break;

            const longIntervalFactor = 1 - reverseLerp(
                loopObject.adjustedDeltaTime, maximum_angle_relevancy_time, minimum_angle_relevancy_time
            );

            if (loopObject.angle !== undefined && current.angle !== undefined) {
                const angleDifference = Math.abs(current.angle - loopObject.angle);
                let angleDifferenceAlternating = Math.PI;

                if (
                    loopObjectPrev0.angle !== undefined
                    && loopObjectPrev1?.angle !== undefined
                    && loopObjectPrev2?.angle !== undefined
                ) {
                    angleDifferenceAlternating = Math.abs(loopObjectPrev1.angle - loopObject.angle);
                    angleDifferenceAlternating += Math.abs(loopObjectPrev2.angle - loopObjectPrev0.angle);

                    let weight = 1;
                    weight *= reverseLerp(
                        Math.min(loopObject.angle, loopObjectPrev0.angle) * 180 / Math.PI, 20, 5
                    );
                    weight *= reverseLerp(
                        Math.max(loopObject.angle, loopObjectPrev0.angle) * 180 / Math.PI, 60, 120
                    );

                    angleDifferenceAlternating = lerp(Math.PI, 0.1 * angleDifferenceAlternating, weight);
                }

                const stackFactor = smootherstep(
                    loopObject.lazyJumpDistance, 0, OsuDifficultyHitObject.normalised_radius
                );
                constantAngleCount += Math.cos(
                    3 * Math.min(
                        degreesToRadians(30),
                        Math.min(angleDifference, angleDifferenceAlternating) * stackFactor
                    )
                ) * longIntervalFactor;
            }

            currentTimeGap = current.startTime - loopObject.startTime;
            index++;
            loopObjectPrev2 = loopObjectPrev1;
            loopObjectPrev1 = loopObjectPrev0;
            loopObjectPrev0 = loopObject;
        }

        return clamp(2 / constantAngleCount, 0.2, 1);
    }

    /** Combines past and future visible object density with velocity and pattern-angle attenuation into the density reading component. */
    private static calculateDensityDifficulty(
        velocity: number,
        constantAngleNerfFactor: number,
        pastObjectDifficultyInfluence: number,
        currentVisibleObjectDensity: number,
        nextObject?: OsuDifficultyHitObject
    ): number {
        const density_multiplier = 2.4;
        const density_difficulty_base = 2.5;

        let futureObjectDifficultyIncrease = Math.sqrt(currentVisibleObjectDensity);

        if (nextObject !== undefined)
            futureObjectDifficultyIncrease *= smootherstep(
                nextObject.lazyJumpDistance, 15, ReadingEvaluator.distance_influence_threshold
            );

        let noteDensityDifficulty = pow(
            pastObjectDifficultyInfluence + futureObjectDifficultyIncrease, 1.7
        ) * 0.4 * constantAngleNerfFactor * velocity;

        noteDensityDifficulty = Math.max(0, noteDensityDifficulty - density_difficulty_base);
        return pow(noteDensityDifficulty, 0.45) * density_multiplier;
    }

    /** Computes the Hidden reading component from approach preempt, visual object density, and a bonus for stacked notes invisible at the preceding note's hit time. */
    private static calculateHiddenDifficulty(
        current: OsuDifficultyHitObject,
        pastObjectDifficultyInfluence: number,
        currentVisibleObjectDensity: number,
        velocity: number,
        constantAngleNerfFactor: number
    ): number {
        const hidden_multiplier = 0.28;

        const preemptFactor = pow(current.preempt, 2.2) * 0.01;
        const densityFactor = pow(currentVisibleObjectDensity + pastObjectDifficultyInfluence, 3.3) * 3;

        let hiddenDifficulty = (preemptFactor + densityFactor) * constantAngleNerfFactor * velocity * 0.01;

        const previousObject = current.previous() as OsuDifficultyHitObject;

        if (
            current.lazyJumpDistance === 0
            && previousObject !== undefined
            && current.opacityAt(previousObject.baseObject.startTime, true) === 0
            && previousObject.startTime > current.startTime - current.preempt
        )
            hiddenDifficulty += 1000000 / pow(current.adjustedDeltaTime, 2);

        return pow(hiddenDifficulty, 0.4) * hidden_multiplier;
    }

    /** Computes high-AR reaction difficulty for objects with clock-rate-adjusted preempt shorter than `500` ms. */
    private static calculatePreemptDifficulty(
        current: OsuDifficultyHitObject, constantAngleNerfFactor: number
    ): number {
        const preempt_multiplier = 227;
        const preempt_starting_point = 500;

        const preemptDifficulty = pow(
            Math.max(preempt_starting_point - current.preempt, 0) / 1000, 2.5
        ) * preempt_multiplier;

        const velocityFactor = (current.jumpDistance / current.adjustedDeltaTime)
            * ReadingEvaluator.highBpmBonus(current.adjustedDeltaTime) * 10;

        const excess = preemptDifficulty - velocityFactor;
        const baseDifficulty = excess > 0 ? velocityFactor + Math.log(1 + excess) : preemptDifficulty;
        const difficulty = 25 * baseDifficulty + 0.06 * velocityFactor * preemptDifficulty;

        return difficulty * constantAngleNerfFactor;
    }

    /** Scales reading difficulty upward for very short inter-note intervals (`ms`). */
    private static highBpmBonus(ms: number): number {
        return 1 / (1 - pow(0.8, ms / 1000));
    }
}