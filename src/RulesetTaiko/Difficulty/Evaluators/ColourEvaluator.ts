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
import {sum} from "../../../Utils/Array";
import {logistic, smootherstep} from "../../../Utils/DiffUtils";
import type {AlternatingMonoPattern, MonoStreak, RepeatingHitPatterns} from "../Preprocessing/Colour/Data";
import type {TaikoDifficultyHitObject} from "../Preprocessing/TaikoDifficultyHitObject";

/** Static evaluator scoring osu!taiko color-switching and pattern complexity for individual hit objects. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class ColourEvaluator {
    /**
     * Evaluates the color difficulty contribution of `current`.
     * Sums contributions whenever `current` starts a {@link MonoStreak}, {@link AlternatingMonoPattern},
     * or {@link RepeatingHitPatterns}, then scales the total by `consistentRatioPenalty`.
     *
     * @param current - Taiko difficulty hit object to evaluate.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        const taikoObject = current as TaikoDifficultyHitObject;
        const colourData = taikoObject.colourData;

        let difficulty = 0;

        if (colourData.monoStreak?.firstHitObject === current)
            difficulty += ColourEvaluator.evaluateMonoStreakDifficulty(colourData.monoStreak);

        if (colourData.alternatingMonoPattern?.firstHitObject === current)
            difficulty += ColourEvaluator.evaluateAlternatingMonoPatternDifficulty(colourData.alternatingMonoPattern);

        if (colourData.repeatingHitPattern?.firstHitObject === current)
            difficulty += ColourEvaluator.evaluateRepeatingHitPatternsDifficulty(colourData.repeatingHitPattern);

        const consistencyPenalty = ColourEvaluator.consistentRatioPenalty(taikoObject);

        difficulty *= consistencyPenalty;
        return difficulty;
    }

    /**
     * Evaluates a {@link MonoStreak}'s difficulty by applying a decaying logistic curve to its position
     * within its parent {@link AlternatingMonoPattern}, scaled by half of the parent's difficulty.
     */
    private static evaluateMonoStreakDifficulty(monoStreak: MonoStreak): number {
        return logistic(Math.E * monoStreak.index - 2 * Math.E) *
            ColourEvaluator.evaluateAlternatingMonoPatternDifficulty(monoStreak.parent) *
            0.5;
    }

    /**
     * Evaluates an {@link AlternatingMonoPattern}'s difficulty by applying a decaying logistic curve to its position
     * within its parent {@link RepeatingHitPatterns}, scaled by the parent's difficulty.
     */
    private static evaluateAlternatingMonoPatternDifficulty(monoPattern: AlternatingMonoPattern): number {
        return logistic(Math.E * monoPattern.index - 2 * Math.E) *
            ColourEvaluator.evaluateRepeatingHitPatternsDifficulty(monoPattern.parent);
    }

    /**
     * Evaluates a {@link RepeatingHitPatterns} node's difficulty in `(0, 2)` from its {@link RepeatingHitPatterns.repetitionInterval},
     * awarding lower values to recently repeated patterns and approaching `2` for longer or novel intervals.
     */
    private static evaluateRepeatingHitPatternsDifficulty(hitPattern: RepeatingHitPatterns): number {
        return 2 * (1 - logistic(Math.E * hitPattern.repetitionInterval - 2 * Math.E));
    }

    /**
     * Computes a penalty multiplier reducing color difficulty when recent rhythm ratios remain consistent.
     * Checks up to `maxObjectToCheck` steps for ratios matching within `threshold` relative tolerance;
     * otherwise scales within `[0.7, 1]` via smootherstep based on maximum deviation from the mean recent ratio.
     *
     * @param hitObject - Taiko difficulty hit object to inspect backwards from.
     * @param threshold - Relative ratio difference tolerance treated as consistent (defaults to `0.01`).
     * @param maxObjectToCheck - Maximum number of lookback iterations (defaults to `64`).
     */
    private static consistentRatioPenalty(hitObject: TaikoDifficultyHitObject, threshold = 0.01, maxObjectToCheck = 64): number {
        let consistentRatioCount = 0;
        let totalRatioCount = 0;
        let current = hitObject;

        const recentRatios: number[] = [];
        const previousObject = current.previous(1) as TaikoDifficultyHitObject;

        for (let i = 0; i < maxObjectToCheck; i++) {
            if (previousObject === undefined)
                break;

            const currentRatio = current.rhythmData.ratio;
            const previousRatio = previousObject.rhythmData.ratio;

            recentRatios.push(currentRatio);

            if (Math.abs(1 - currentRatio / previousRatio) <= threshold) {
                consistentRatioCount++;
                totalRatioCount += currentRatio;
                break;
            }

            current = previousObject;
        }

        if (consistentRatioCount > 0)
            return Math.max(1 - totalRatioCount / (consistentRatioCount + 1) * 0.80, 0);

        if (recentRatios.length <= 1)
            return 1;

        const maxRatioDeviation = Math.max(
            ...recentRatios.map(r => Math.abs(r - (sum(recentRatios) / recentRatios.length)))
        );

        return 0.7 + 0.3 * smootherstep(maxRatioDeviation, 0, 1);
    }
}