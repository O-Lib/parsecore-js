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
import {gaussianCurve, logistic, pow, reverseLerp} from "../../../Utils/DiffUtils";
import {isNormalNumber} from "../../../Utils/MathUtils";
import {Hit} from "../../Objects/Hit";
import type {SameRhythmHitObjectGrouping} from "../Preprocessing/Rhythm/Data";
import type {TaikoDifficultyHitObject} from "../Preprocessing/TaikoDifficultyHitObject";

/** Static evaluator scoring osu!taiko rhythm complexity from grouped note intervals and pattern transitions. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class RhythmEvaluator {
    /**
     * Evaluates the rhythm difficulty contribution of `current`.
     * Returns `0` for non-{@link Hit} objects and for notes that do not begin a {@link SameRhythmHitObjectGrouping}.
     * Takes the greater of the same-rhythm group score and any starting {@link SamePatternsGroupedHitObjects} score,
     * then multiplies by repeated-interval and long-gap penalties.
     *
     * @param current - Taiko difficulty hit object to evaluate.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        if (!(current.baseObject instanceof Hit))
            return 0;

        const rhythmData = (current as TaikoDifficultyHitObject).rhythmData;
        const hitWindow = current.hitWindowGreat;

        let difficulty = 0;
        let sameRhythm = 0;
        let samePattern = 0;
        let intervalPenalty = 0;
        let gapPenalty = 0;

        if (rhythmData.sameRhythmGroupedHitObjects?.firstHitObject === current) {
            sameRhythm += 10 * RhythmEvaluator.evaluateRhythmObjects(rhythmData.sameRhythmGroupedHitObjects, hitWindow);
            intervalPenalty = RhythmEvaluator.repeatedIntervalPenalty(rhythmData.sameRhythmGroupedHitObjects, hitWindow);
            gapPenalty = RhythmEvaluator.longGapPenalty(rhythmData.sameRhythmGroupedHitObjects.previous);
        }

        if (rhythmData.samePatternsGroupedHitObjects?.firstHitObject === current)
            samePattern += 1.15 * RhythmEvaluator.ratioDifficulty(rhythmData.samePatternsGroupedHitObjects.IntervalRatio);

        difficulty += Math.max(sameRhythm, samePattern) * intervalPenalty * gapPenalty;
        return difficulty;
    }

    /**
     * Scores a {@link SameRhythmHitObjectGrouping} from its interval ratio difficulty, repeated-interval penalty,
     * excess duration relative to the preceding grouping's interval, and total duration relative to `hitWindow`,
     * raised to the `0.75` power.
     */
    private static evaluateRhythmObjects(rhythmGrouped: SameRhythmHitObjectGrouping, hitWindow: number): number {
        let intervalDifficulty = RhythmEvaluator.ratioDifficulty(rhythmGrouped.hitObjectIntervalRatio);
        intervalDifficulty *= RhythmEvaluator.repeatedIntervalPenalty(rhythmGrouped, hitWindow);

        const previousInterval = rhythmGrouped.previous?.hitObjectInterval;

        if (previousInterval !== undefined && rhythmGrouped.hitObjects.length > 1) {
            const expectedDuration = previousInterval * rhythmGrouped.hitObjects.length;
            const durationDifference = rhythmGrouped.duration - expectedDuration;

            if (durationDifference > 0) {
                intervalDifficulty *= logistic(durationDifference / hitWindow, 0.35, 2);
            }
        }

        intervalDifficulty *= logistic(rhythmGrouped.duration / hitWindow, 0.3, 2);

        return pow(intervalDifficulty, 0.75);
    }

    /**
     * Penalizes rhythm difficulty when recent groupings share matching intervals within `threshold` relative tolerance
     * (applying a `0.8` factor across the last 3 groupings, or 4 when the current grouping has fewer than 6 notes),
     * combined with a group-duration factor floored at `0.5`.
     */
    private static repeatedIntervalPenalty(
        rhythmGrouped: SameRhythmHitObjectGrouping, hitWindow: number, threshold = 0.1
    ): number {
        const sameInterval = (
            startObject: SameRhythmHitObjectGrouping, intervalCount: number
        ) => {
            const intervals: (number | undefined)[] = [];

            let currentObject: SameRhythmHitObjectGrouping | undefined = startObject;
            for (let i = 0; i < intervalCount && currentObject !== undefined; i++) {
                intervals.push(currentObject.hitObjectInterval);
                currentObject = currentObject.previous;
            }

            for (let i = intervals.length - 1; i >= 0; i--) {
                if (intervals[i] === undefined)
                    intervals.splice(i, 1);
            }

            if (intervals.length < intervalCount)
                return 1;

            for (let i = 0; i < intervals.length; i++) {
                for (let j = i + 1; j < intervals.length; j++) {
                    const ratio = intervals[i]! / intervals[j]!;
                    if (Math.abs(1 - ratio) <= threshold)
                        return 0.80;
                }
            }

            return 1;
        };

        const longIntervalPenalty = sameInterval(rhythmGrouped, 3);
        const shortIntervalPenalty = rhythmGrouped.hitObjects.length < 6
            ? sameInterval(rhythmGrouped, 4)
            : 1;

        const durationPenalty = Math.max(1 - rhythmGrouped.duration * 2 / hitWindow, 0.5);

        return Math.min(longIntervalPenalty, shortIntervalPenalty) * durationPenalty;
    }

    /**
     * Reduces rhythm difficulty by up to `75%` when the preceding grouping was short and followed a long gap
     * relative to its internal rhythm interval.
     * Returns `1` when `previous` is `undefined`.
     */
    private static longGapPenalty(previous?: SameRhythmHitObjectGrouping): number {
        if (previous === undefined)
            return 1;

        const gapInterval = previous.firstHitObject.deltaTime;
        const rhythmInterval = previous.hitObjectInterval ?? gapInterval;
        const rhythmLength = previous.hitObjects.length;

        const gapRatio = gapInterval / Math.max(rhythmInterval, 1);
        const gapFactor = logistic(gapRatio, 1.75, 20);
        const lengthFactor = reverseLerp(rhythmLength, 8, 2);

        return 1 - 0.75 * gapFactor * lengthFactor;
    }

    /**
     * Scores the rhythmic irregularity of an interval `ratio` using `terms` harmonic cosine penalties,
     * an inverse-ratio term, and a difference of bell curves centered at `1`, clamped at `0` and normalized by `sqrt(8)`.
     * Simple rational subdivisions yield lower scores than irregular transitions.
     */
    private static ratioDifficulty(ratio: number, terms = 8): number {
        let difficulty = 0;
        ratio = isNormalNumber(ratio) ? ratio : 0;

        for (let i = 1; i <= terms; ++i)
            difficulty += RhythmEvaluator.termPenalty(ratio, i, 4, 1);

        difficulty += terms / (1 + ratio);
        difficulty += gaussianCurve(ratio, 1, 0.21);
        difficulty -= gaussianCurve(ratio, 1, 0.13);
        difficulty = Math.max(difficulty, 0);
        difficulty /= Math.sqrt(8);

        return difficulty;
    }

    /** Evaluates a periodic cosine penalty `-multiplier * cos(denominator * π * ratio)^power` targeting multiples of `1 / denominator`. */
    private static termPenalty(ratio: number, denominator: number, power: number, multiplier: number): number {
        return -multiplier * pow(Math.cos(denominator * Math.PI * ratio), power);
    }
}