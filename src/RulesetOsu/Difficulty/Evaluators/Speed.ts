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

import {inspect} from "node:util";
import type {DifficultyHitObject} from "../../../Ruleset/Difficulty/DifficultyHitObject";
import {toInt} from "../../../Utils/ConvertNumber";
import {
    BPMToMilliseconds,
    logistic,
    millisecondsToBPM,
    pow,
    reverseLerp,
    smoothstepBellCurve
} from "../../../Utils/DiffUtils";
import {clamp} from "../../../Utils/MathUtils";
import {Slider} from "../../Objects/Slider";
import {Spinner} from "../../Objects/Spinner";
import {OsuDifficultyHitObject} from "../OsuDifficultyHitObject";

/** Evaluates raw tapping speed difficulty from inter-note strain time, high-BPM acceleration, and double-tap feasibility. */
// biome-ignore lint/complexity/noStaticOnlyClass: Organization
export class SpeedEvaluator {
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        const osuCurrObject = current as OsuDifficultyHitObject;
        const osuPrevObject = current.previous() as OsuDifficultyHitObject;

        let deltaTime = osuCurrObject.adjustedDeltaTime;
        if (osuPrevObject !== undefined) {
            const next_delta_influence_on_doubletaps = 0.65;

            const doubleTapFeasibility = osuCurrObject.calculateDoubleTapFeasibility();
            deltaTime += osuPrevObject.adjustedDeltaTime * doubleTapFeasibility * next_delta_influence_on_doubletaps;
        }

        return SpeedEvaluator.calculateSpeedBonus(deltaTime);
    }

    private static calculateSpeedBonus(delta: number): number {
        const min_speed_bonus = 200;
        const speed_balacing_factor = 44;

        let speedBonus = 0;

        if (millisecondsToBPM(delta) > min_speed_bonus)
            speedBonus = pow((BPMToMilliseconds(min_speed_bonus) - delta) / speed_balacing_factor, 2.1);

        return (1 + speedBonus) * 1000 / delta;
    }
}

/** Evaluates tapping rhythm complexity by tracking constant-tempo note groups ("islands") and tempo transitions over recent history. */
// biome-ignore lint/complexity/noStaticOnlyClass: Organization
export class RhythmEvaluator {
    /**
     * Computes a rhythm difficulty multiplier (`>= 1`, or `0` for spinners) for `current` by inspecting up to
     * 32 preceding objects within 5 seconds, scoring non-integer interval ratios, slider transitions,
     * repeated island patterns, and double-tap feasibility.
     *
     * @param current - Difficulty hit object to evaluate.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        if (current.baseObject instanceof Spinner)
            return 0;

        const history_time_max = 5 * 1000;
        const history_objects_max = 32;
        const rhythm_overall_multiplier = 1.5;
        const delta_min_value = 1e-7;

        let rhythmComplexitySum = 0;
        let island = new Island(2147483647);
        let previousIsland = new Island(2147483647);
        let startDifficulty = 0;
        let firstDeltaSwitch = false;
        let rhythmStart = 0;

        const deltaDifferenceEpsilon = (current as OsuDifficultyHitObject).hitWindowGreat * 0.3;
        const islands: Island[] = [];
        const historicalNoteCount = Math.min(current.index, history_objects_max);

        while (
            rhythmStart < historicalNoteCount - 2
            && current.startTime - (current.previous(rhythmStart)?.startTime ?? 0) < history_time_max
            ) {
            rhythmStart++;
        }

        let previousObject = current.previous(rhythmStart) as OsuDifficultyHitObject;
        let lastPreviousObject = current.previous(rhythmStart + 1) as OsuDifficultyHitObject;

        for (let i = rhythmStart; i > 0; i--) {
            const currentObject = current.previous(i - 1) as OsuDifficultyHitObject;
            if (currentObject.baseObject instanceof Spinner)
                continue;

            const timeDecay = (history_time_max - (current.startTime - currentObject.startTime))
                / history_time_max;

            const noteDecay = (historicalNoteCount - i) / historicalNoteCount;
            const currHistoricalDecay = Math.min(noteDecay, timeDecay);
            const currentDelta = Math.max(currentObject.deltaTime, delta_min_value);
            const previousDelta = Math.max(previousObject.deltaTime, delta_min_value);
            const deltaDifference = Math.abs(previousDelta - currentDelta);

            if (island.delta === 2147483647)
                island = new Island(toInt(currentDelta));

            const deltaDifferenceRatio = Math.max(previousDelta, currentDelta) /
                Math.min(previousDelta, currentDelta);

            const differenceMultiplier = clamp(2 - deltaDifferenceRatio / 8, 0, 1);
            const windowPenalty = clamp(
                (deltaDifference - deltaDifferenceEpsilon) / deltaDifferenceEpsilon, 0, 1
            );
            let effectiveDifficulty = RhythmEvaluator.getEffectiveDifficulty(deltaDifferenceRatio);

            if (previousObject.baseObject instanceof Slider) {
                const sliderLazyEndDelta = currentObject.minimumJumpTime;
                const sliderLazyDeltaDifferenceRatio = Math.max(sliderLazyEndDelta, currentDelta) /
                    Math.min(sliderLazyEndDelta, currentDelta);

                const sliderRealEndDelta = currentObject.lastObjectEndDeltaTime;
                const sliderRealDeltaDifferenceRatio = Math.max(sliderRealEndDelta, currentDelta) /
                    Math.min(sliderRealEndDelta, currentDelta);

                const sliderEffectiveDifficulty = Math.min(
                    RhythmEvaluator.getEffectiveDifficulty(sliderLazyDeltaDifferenceRatio),
                    RhythmEvaluator.getEffectiveDifficulty(sliderRealDeltaDifferenceRatio)
                );

                effectiveDifficulty = Math.min(sliderEffectiveDifficulty, effectiveDifficulty);
            }

            effectiveDifficulty *= windowPenalty * differenceMultiplier;

            if (deltaDifference < deltaDifferenceEpsilon)
                island.addDelta(toInt(currentDelta));

            if (firstDeltaSwitch) {
                if (deltaDifference > deltaDifferenceEpsilon) {
                    if (currentObject.baseObject instanceof Slider)
                        effectiveDifficulty *= 0.5;

                    if (island.isSimilarPolarity(previousIsland, deltaDifferenceEpsilon))
                        effectiveDifficulty *= 0.5;

                    if (
                        Math.max(lastPreviousObject.deltaTime, delta_min_value) > previousDelta + deltaDifferenceEpsilon
                        && previousDelta > currentDelta + deltaDifferenceEpsilon
                    )
                        effectiveDifficulty *= 0.125;

                    if (previousIsland.deltaCount === island.deltaCount)
                        effectiveDifficulty *= 0.5;

                    const isSpeedingUp = previousDelta > currentDelta + deltaDifferenceEpsilon;
                    if (isSpeedingUp)
                        effectiveDifficulty *= 0.65;

                    let found = false;

                    for (const existingIsland of islands) {
                        if (existingIsland.almostEquals(island, deltaDifferenceEpsilon)) {
                            if (previousIsland.almostEquals(island, deltaDifferenceEpsilon))
                                existingIsland.occurrences++;

                            const power = logistic(
                                island.delta, 58.33, 0.24, 2.75
                            );
                            effectiveDifficulty *= Math.min(
                                3 / existingIsland.occurrences, pow(1 / existingIsland.occurrences, power)
                            );

                            found = true;
                            break;
                        }
                    }

                    if (!found && island.deltaCount > 0)
                        islands.push(island);

                    if (island.deltaCount > 1)
                        rhythmComplexitySum += Math.sqrt(effectiveDifficulty * startDifficulty) * currHistoricalDecay;
                    else
                        rhythmComplexitySum += 0.7 * currHistoricalDecay;

                    startDifficulty = effectiveDifficulty;

                    if (previousDelta + deltaDifferenceEpsilon < currentDelta)
                        firstDeltaSwitch = false;

                    previousIsland = island;
                    island = new Island(toInt(currentDelta));
                }
            } else if (previousDelta > currentDelta + deltaDifferenceEpsilon) {
                firstDeltaSwitch = true;

                if (currentObject.baseObject instanceof Slider)
                    effectiveDifficulty *= 0.6;

                if (previousObject.baseObject instanceof Slider)
                    effectiveDifficulty *= 0.6;

                startDifficulty = effectiveDifficulty;
                island = new Island(toInt(currentDelta));
            }

            lastPreviousObject = previousObject;
            previousObject = currentObject;
        }

        rhythmComplexitySum *= reverseLerp(island.deltaCount, 22, 3);
        rhythmComplexitySum *= 1 - (current as OsuDifficultyHitObject).calculateDoubleTapFeasibility();

        return Math.sqrt(4 + rhythmComplexitySum * rhythm_overall_multiplier) / 2;
    }

    /** Scores an inter-note interval ratio based on how far its fractional part lies from a clean integer multiple. */
    private static getEffectiveDifficulty(deltaDifferenceRatio: number): number {
        const rhythm_ratio_difficulty_multiplier = 20;

        const deltaDifferenceFraction = deltaDifferenceRatio - Math.trunc(deltaDifferenceRatio);
        return 1 + rhythm_ratio_difficulty_multiplier * Math.min(0.5, smoothstepBellCurve(deltaDifferenceFraction));
    }
}

// biome-ignore lint/complexity/noStaticOnlyClass: Organization
export class StaminaEvaluator {
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        if (current.baseObject instanceof Spinner)
            return 0;

        const osuCurrObject = current as OsuDifficultyHitObject;
        const osuPrevObject = osuCurrObject.previous() as OsuDifficultyHitObject;

        let deltaTime = osuCurrObject.adjustedDeltaTime;
        if (osuPrevObject !== undefined) {
            const next_delta_influence_on_doubletaps = 1;

            const doubleTapFeasibility = osuCurrObject.calculateDoubleTapFeasibility();

            deltaTime += osuPrevObject.adjustedDeltaTime * doubleTapFeasibility * next_delta_influence_on_doubletaps;
        }

        return 1000 / deltaTime;
    }
}

/** Tracks a consecutive run of notes sharing approximately the same inter-note delta time within {@link RhythmEvaluator}. */
class Island {
    /** Number of intervals accumulated in this island. */
    public deltaCount: number = 1;
    /** Number of times an equivalent island has recurred in the active rhythm history. */
    public occurrences: number = 1;

    /**
     * Creates a rhythm island starting with `delta` ms, floored at {@link OsuDifficultyHitObject.min_delta_time}.
     *
     * @param delta - Representative inter-note delta time in milliseconds.
     */
    constructor(
        public delta: number
    ) {
        this.delta = Math.max(delta, OsuDifficultyHitObject.min_delta_time);
    }

    /** Records an additional interval in this island, initializing {@link delta} if it still holds the sentinel value. */
    public addDelta(delta: number): void {
        if (this.delta === 2147483647)
            this.delta = Math.max(delta, OsuDifficultyHitObject.min_delta_time);

        this.deltaCount++;
    }

    /** Returns `true` when both multi-note islands match in tempo within `epsilon` ms and share the same note-count parity. */
    public isSimilarPolarity(other: Island, epsilon: number): boolean {
        if (this.deltaCount <= 1 || other.deltaCount <= 1)
            return false;

        return Math.abs(this.delta - other.delta) < epsilon && this.deltaCount % 2 === other.deltaCount % 2;
    }

    /** Returns `true` when both islands have identical {@link deltaCount} and match in {@link delta} within `epsilon` ms. */
    public almostEquals(other: Island, epsilon: number): boolean {
        return Math.abs(this.delta - other.delta) < epsilon && this.deltaCount === other.deltaCount;
    }

    [inspect.custom](): string {
        return `${this.delta}x${this.deltaCount}`;
    }
}