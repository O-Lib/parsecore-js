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

import type {Mod} from "../../Ruleset/Mods/Mod";
import {ModScoreV2} from "../../Ruleset/Mods/ModScoreV2";
import {HitResult} from "../../Ruleset/Score/HitResult";
import type {ScoreInfo} from "../../Ruleset/Score/ScoreInfo";
import {toInt} from "../../Utils/ConvertNumber";
import {pow} from "../../Utils/DiffUtils";
import type {OsuDifficultyAttributes} from "../Difficulty/OsuAttributes";
import {OsuModAutopilot} from "../Mods/OsuModAutopilot";
import {OsuModDaycore} from "../Mods/OsuModDaycore";
import {OsuModDoubleTime} from "../Mods/OsuModDoubleTime";
import {OsuModEasy} from "../Mods/OsuModEasy";
import {OsuModFlashlight} from "../Mods/OsuModFlashlight";
import {OsuModHalfTime} from "../Mods/OsuModHalfTime";
import {OsuModHardRock} from "../Mods/OsuModHardRock";
import {OsuModHidden} from "../Mods/OsuModHidden";
import {OsuModNightcore} from "../Mods/OsuModNightcore";
import {OsuModNoFail} from "../Mods/OsuModNoFail";
import {OsuModRelax} from "../Mods/OsuModRelax";
import {OsuModSpunOut} from "../Mods/OsuModSpunOut";

/** Estimates total misses (including hidden slider breaks) on a classic osu!standard score from its legacy ScoreV1 total score and max combo. */
export class OsuLegacyScoreMissCalculator {
    /**
     * Initializes a legacy score miss estimator.
     *
     * @param scoreInfo - Classic score containing `legacyTotalScore`, `maxCombo`, `accuracy`, and hit statistics.
     * @param mods - Active mods applied to the score.
     * @param attributes - Precomputed {@link OsuDifficultyAttributes} with legacy score baseline fields.
     */
    constructor(
        private readonly scoreInfo: ScoreInfo,
        private readonly mods: Mod[],
        private readonly attributes: OsuDifficultyAttributes
    ) {
    }

    /** Estimates the effective miss count by comparing leftover score beyond the max-combo segment against the expected remaining score, bounded by combo-based miss limits. */
    public calculate(): number {
        if (
            this.attributes.maxCombo === 0 ||
            this.scoreInfo.legacyTotalScore === undefined ||
            this.scoreInfo.legacyTotalScore === 0
        )
            return 0;

        const scoreV1Multiplier = this.attributes.legacyScoreBaseMultiplier * this.getLegacyScoreMultiplier();
        const relevantComboPerObject = this.calculateRelevantScoreComboPerObject();
        const maximumMissCount = this.calculateMaximumComboBasedMissCount();
        const scoreObtainedDuringMaxCombo = this.calculateScoreAtCombo(
            this.scoreInfo.maxCombo, relevantComboPerObject, scoreV1Multiplier
        );

        const remainingScore = this.scoreInfo.legacyTotalScore - scoreObtainedDuringMaxCombo;
        if (remainingScore <= 0)
            return maximumMissCount;

        const remainingCombo = this.attributes.maxCombo - this.scoreInfo.maxCombo;
        const expectedRemainingScore = this.calculateScoreAtCombo(
            remainingCombo, relevantComboPerObject, scoreV1Multiplier
        );

        let scoreBasedMissCount = expectedRemainingScore / remainingScore;
        scoreBasedMissCount = Math.max(scoreBasedMissCount, 1);

        return Math.min(scoreBasedMissCount, maximumMissCount);
    }

    /** Computes the combined legacy mod score multiplier across active mods (returning `0` for Relax or Autopilot). */
    private getLegacyScoreMultiplier(): number {
        const scoreV2 = this.mods.some(m => m instanceof ModScoreV2);

        let multiplier = 1;
        for (const mod of this.mods) {
            if (mod instanceof OsuModNoFail)
                multiplier *= scoreV2 ? 1 : 0.5;

            else if (mod instanceof OsuModEasy)
                multiplier *= 0.5;

            else if (
                mod instanceof OsuModHalfTime ||
                mod instanceof OsuModDaycore
            )
                multiplier *= 0.3;

            else if (mod instanceof OsuModHidden)
                multiplier *= 1.06;

            else if (mod instanceof OsuModHardRock)
                multiplier *= scoreV2 ? 1.10 : 1.06;

            else if (
                mod instanceof OsuModDoubleTime ||
                mod instanceof OsuModNightcore
            )
                multiplier *= scoreV2 ? 1.20 : 1.12;

            else if (mod instanceof OsuModFlashlight)
                multiplier *= 1.12;

            else if (mod instanceof OsuModSpunOut)
                multiplier *= 0.9;

            else if (
                mod instanceof OsuModRelax ||
                mod instanceof OsuModAutopilot
            )
                return 0;
        }

        return multiplier;
    }

    /** Approximates the average combo contributed per scored hit object from simulated maximum legacy combo score. */
    private calculateRelevantScoreComboPerObject(): number {
        let comboScore = this.attributes.maximumLegacyComboScore;
        comboScore /= 300 / 25 * this.attributes.legacyScoreBaseMultiplier;

        let result = (this.attributes.maxCombo - 2) * this.attributes.maxCombo;
        result /= Math.max(this.attributes.maxCombo + 2 * (comboScore - 1), 1);

        return result;
    }

    /** Computes an upper bound on estimated misses from max combo drop, imperfect hit count, and maximum physically possible slider breaks. */
    private calculateMaximumComboBasedMissCount(): number {
        const countMiss = this.scoreInfo.statistics.get(HitResult.Miss) ?? 0;

        if (this.attributes.sliderCount <= 0)
            return countMiss;

        const countOk = this.scoreInfo.statistics.get(HitResult.Ok) ?? 0;
        const countMeh = this.scoreInfo.statistics.get(HitResult.Meh) ?? 0;
        const totalImperfectHits = countOk + countMeh + countMiss;
        const likelyMissedSliderendPortion = 0.04 + 0.06 *
            pow(Math.min(this.attributes.aimTopWeightedSliderFactor, 1), 2);

        const fullComboThreshold = this.attributes.maxCombo -
            Math.min(4 + likelyMissedSliderendPortion * this.attributes.sliderCount, this.attributes.sliderCount);

        let missCount = 0;
        if (this.scoreInfo.maxCombo < fullComboThreshold)
            missCount = pow(fullComboThreshold / Math.max(1, this.scoreInfo.maxCombo), 2.5);

        missCount = Math.min(missCount, totalImperfectHits);

        const maxPossibleSliderBreaks = Math.min(
            this.attributes.sliderCount, toInt((this.attributes.maxCombo - this.scoreInfo.maxCombo) / 2)
        );
        const sliderBreaks = missCount - countMiss;

        if (sliderBreaks > maxPossibleSliderBreaks)
            missCount = countMiss + maxPossibleSliderBreaks;

        return missCount;
    }

    /** Estimates the legacy ScoreV1 points (combo score plus base/nested non-combo score) accumulated across a continuous streak of `combo`. */
    private calculateScoreAtCombo(combo: number, relevantComboPerObject: number, scoreV1Multiplier: number): number {
        const countGreat = this.scoreInfo.statistics.get(HitResult.Great) ?? 0;
        const countOk = this.scoreInfo.statistics.get(HitResult.Ok) ?? 0;
        const countMeh = this.scoreInfo.statistics.get(HitResult.Meh) ?? 0;
        const countMiss = this.scoreInfo.statistics.get(HitResult.Miss) ?? 0;
        const totalHits = countGreat + countOk + countMeh + countMiss;
        const estimatedObjects = combo / relevantComboPerObject - 1;

        let comboScore = relevantComboPerObject > 0
            ? (2 * (relevantComboPerObject - 1) + (estimatedObjects - 1) * relevantComboPerObject) *
            estimatedObjects / 2
            : 0;

        comboScore *= this.scoreInfo.accuracy * 300 / 25 * scoreV1Multiplier;

        const objectsHit = (totalHits - countMiss) * combo / this.attributes.maxCombo;
        const nonComboScore = (300 + this.attributes.nestedScorePerObject) *
            this.scoreInfo.accuracy *
            objectsHit;

        return comboScore + nonComboScore;
    }
}