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

import {isHasDuration} from "../../Interfaces/HitObjects/HasDuration";
import {isHasPath} from "../../Interfaces/HitObjects/HasPath";
import type {ILegacyScoreSimulator} from "../../Interfaces/ILegacyScoreSimulator";
import type {Beatmap} from "../../Parse/Beatmap";
import type {Mod} from "../../Ruleset/Mods/Mod";
import {ModScoreV2} from "../../Ruleset/Mods/ModScoreV2";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import {HitResult} from "../../Ruleset/Score/HitResult";
import {type LegacyBeatmapConversionDifficultyInfo, LegacyScoreAttributes} from "../../Ruleset/Score/Legacy";
import type {WorkingBeatmap} from "../../Ruleset/WorkingBeatmap";
import {sum} from "../../Utils/Array";
import {toF32, toInt} from "../../Utils/ConvertNumber";
import {roundHalfEven} from "../../Utils/MathUtils";
import {RulesetExtensions} from "../../Utils/RulesetExtensions";
import {TaikoModDaycore} from "../Mods/TaikoModDaycore";
import {TaikoModDoubleTime} from "../Mods/TaikoModDoubleTime";
import {TaikoModEasy} from "../Mods/TaikoModEasy";
import {TaikoModFlashlight} from "../Mods/TaikoModFlashlight";
import {TaikoModHalfTime} from "../Mods/TaikoModHalfTime";
import {TaikoModHardRock} from "../Mods/TaikoModHardRock";
import {TaikoModHidden} from "../Mods/TaikoModHidden";
import {TaikoModNightcore} from "../Mods/TaikoModNightcore";
import {TaikoModNoFail} from "../Mods/TaikoModNoFail";
import {TaikoModRelax} from "../Mods/TaikoModRelax";
import {DrumRoll, DrumRollTick} from "../Objects/DrumRoll";
import {Hit} from "../Objects/Hit";
import {Swell, SwellTick} from "../Objects/Swell";
import {StrongNestedHitObject, TaikoStrongableHitObject} from "../Objects/TaikoStrongableHitObject";
import {Taiko} from "../Taiko";

/** Simulates legacy osu!taiko ScoreV1 attributes and mod score multipliers. */
export class TaikoLegacyScoreSimulator implements ILegacyScoreSimulator {
    private legacyBonusScore: number = 0;
    private standardisedBonusScore: number = 0;
    private combo: number = 0;
    private difficultyPeppyStars: number = 0;
    private playableBeatmap!: Beatmap;

    /**
     * Simulates an ideal legacy osu!taiko play across `playableBeatmap` to compute maximum accuracy,
     * combo, and bonus score components along with the standardised-to-legacy bonus ratio and max combo.
     * Computes legacy peppy star difficulty from the base beatmap with `circleSize` forced to `2`.
     *
     * @param workingBeatmap - Working beatmap supplying the pre-conversion beatmap for object counts, drain length, and base difficulty.
     * @param playableBeatmap - Converted osu!taiko beatmap whose hit objects are simulated.
     */
    public simulate(workingBeatmap: WorkingBeatmap, playableBeatmap: Beatmap): LegacyScoreAttributes {
        this.legacyBonusScore = 0;
        this.standardisedBonusScore = 0;
        this.combo = 0;
        this.playableBeatmap = playableBeatmap;

        let countNormal = 0;
        let countSlider = 0;
        let countSpinner = 0;

        const baseBeatmap = workingBeatmap.beatmap;

        for (const hitObject of baseBeatmap.hitObjects) {
            if (isHasPath(hitObject))
                countSlider++;
            else if (isHasDuration(hitObject))
                countSpinner++;
            else
                countNormal++;
        }

        const objectCount = countNormal + countSlider + countSpinner;
        let drainLength = 0;

        if (baseBeatmap.hitObjects.length > 0) {
            const breakLength = sum(
                baseBeatmap.breaks,
                b => toInt(roundHalfEven(b.endTime)) - toInt(roundHalfEven(b.startTime))
            );

            drainLength = toInt((
                toInt(roundHalfEven(baseBeatmap.hitObjects.at(-1)!.startTime)) -
                toInt(roundHalfEven(baseBeatmap.hitObjects[0].startTime)) -
                breakLength
            ) / 1000);
        }

        const alteredDifficulty = baseBeatmap.difficulty.clone();
        alteredDifficulty.circleSize = 2;

        this.difficultyPeppyStars = RulesetExtensions.calculateDifficultyPeppyStars(
            alteredDifficulty, objectCount, drainLength
        );

        let attributes = new LegacyScoreAttributes();

        for (let i = 0; i < playableBeatmap.hitObjects.length; ++i)
            attributes = this.simulateHit(
                playableBeatmap.hitObjects[i],
                attributes,
                i < playableBeatmap.hitObjects.length - 1
                    ? playableBeatmap.hitObjects[i + 1]
                    : undefined
            );

        attributes.bonusScoreRatio = this.legacyBonusScore === 0
            ? 0
            : this.standardisedBonusScore / this.legacyBonusScore;

        attributes.bonusScore = this.legacyBonusScore;
        attributes.maxCombo = this.combo;

        return attributes;
    }

    /**
     * Calculates the combined legacy osu!taiko score multiplier for the active mods.
     * Applies `0.5x` for Easy and No Fail (`1x` under ScoreV2), `0.3x` for Half Time/Daycore,
     * `1.06x` for Hidden/Hard Rock, `1.12x` for Double Time/Nightcore/Flashlight, and returns `0` immediately if Relax is active.
     *
     * @param mods - Active mods applied to the play.
     * @param _difficulty - Unused pre-conversion difficulty metrics retained for {@link ILegacyScoreSimulator} compatibility.
     */
    public getLegacyScoreMultiplier(mods: Mod[], _difficulty: LegacyBeatmapConversionDifficultyInfo): number {
        const scoreV2 = mods.some(m => m instanceof ModScoreV2);

        let multiplier = 1;
        for (const mod of mods) {
            if (mod instanceof TaikoModNoFail)
                multiplier *= scoreV2 ? 1 : 0.5;

            else if (mod instanceof TaikoModEasy)
                multiplier *= 0.5;

            else if (
                mod instanceof TaikoModHalfTime
                || mod instanceof TaikoModDaycore
            )
                multiplier *= 0.3;

            else if (
                mod instanceof TaikoModHidden
                || mod instanceof TaikoModHardRock
            ) {
                multiplier *= 1.06;
            } else if (
                mod instanceof TaikoModDoubleTime
                || mod instanceof TaikoModNightcore
                || mod instanceof TaikoModFlashlight
            )
                multiplier *= 1.12;

            else if (mod instanceof TaikoModRelax)
                return 0;
        }

        return multiplier;
    }

    /**
     * Simulates a single hit object's legacy score contribution, updating accumulated combo, bonus totals,
     * and the returned {@link LegacyScoreAttributes}.
     * Expands {@link Swell} and {@link DrumRoll} objects into their simulated tick hits, applies kiai `1.2x`
     * scaling, combo multipliers (capped at 100 combo in steps of 10), and `2x` strong/swell doubling,
     * and skips {@link StrongNestedHitObject} instances whose doubling is handled on the parent.
     *
     * @param hitObject - Current hit object or synthetic tick being simulated.
     * @param attributes - Running legacy score attributes accumulator.
     * @param nextHitObject - Following top-level hit object, used to check whether a drum roll's trailing tick is hittable.
     */
    private simulateHit(
        hitObject: HitObject, attributes: LegacyScoreAttributes, nextHitObject?: HitObject
    ): LegacyScoreAttributes {
        let increaseCombo = true;
        let addScoreComboMultiplier = false;
        let isBonus = false;
        let bonusResult = HitResult.None;
        let scoreIncrease = 0;

        if (hitObject instanceof SwellTick) {
            scoreIncrease = 300;
            increaseCombo = false;
            isBonus = true;
            bonusResult = HitResult.IgnoreHit;
        } else if (hitObject instanceof DrumRollTick) {
            scoreIncrease = 300;
            increaseCombo = false;
            isBonus = true;
            bonusResult = HitResult.SmallBonus;
        } else if (hitObject instanceof Swell) {
            const minimum_rotations_per_second = 7.5;

            let halfSpinsRequiredForCompletion = toInt(hitObject.duration / 1000 * minimum_rotations_per_second);
            halfSpinsRequiredForCompletion = Math.max(
                1, toInt(toF32(halfSpinsRequiredForCompletion * toF32(1.65)))
            );
            halfSpinsRequiredForCompletion = Math.max(
                1, toInt(toF32(halfSpinsRequiredForCompletion * toF32(1.5)))
            );

            for (let i = 0; i <= halfSpinsRequiredForCompletion; i++)
                attributes = this.simulateHit(new SwellTick(), attributes, undefined);

            scoreIncrease = 300;
            addScoreComboMultiplier = true;
            increaseCombo = false;
            isBonus = true;
            bonusResult = HitResult.LargeBonus;
        } else if (hitObject instanceof Hit) {
            scoreIncrease = 300;
            addScoreComboMultiplier = true;
        } else if (hitObject instanceof DrumRoll) {
            const minHitDelay = this.getSliderTaikoMinHitDelay(hitObject);

            const nextObjectHittableStartTime = nextHitObject instanceof DrumRoll
                ? nextHitObject.startTime - this.getSliderTaikoMinHitDelay(nextHitObject)
                : nextHitObject?.startTime;

            const endPointHittable = nextObjectHittableStartTime === undefined
                || nextObjectHittableStartTime - (hitObject.endTime + toInt(minHitDelay)) > toInt(minHitDelay);

            const hittableEndTime = endPointHittable ? hitObject.endTime + toInt(minHitDelay) : hitObject.endTime;

            for (let i = hitObject.startTime; i < hittableEndTime; i += minHitDelay) {
                const drumRollTick = new DrumRollTick(hitObject);
                drumRollTick.isStrong = hitObject.isStrong;

                attributes = this.simulateHit(drumRollTick, attributes, undefined);
            }

            return attributes;
        } else if (hitObject instanceof StrongNestedHitObject)
            return attributes;

        if (hitObject instanceof DrumRollTick) {
            if (this.playableBeatmap.controlPoints.effectPointAt(hitObject.parent.startTime).kiaiMode)
                scoreIncrease = toInt(scoreIncrease * toF32(1.2));

            if (hitObject.isStrong)
                scoreIncrease += toInt(scoreIncrease / 5);
        }

        let comboScoreIncrease = 0;

        if (addScoreComboMultiplier) {
            const oldScoreIncrease = scoreIncrease;

            scoreIncrease += toInt(scoreIncrease / 35) * 2 *
                (this.difficultyPeppyStars + 1) *
                toInt(Math.min(100, this.combo) / 10);

            if (hitObject instanceof Swell) {
                if (this.playableBeatmap.controlPoints.effectPointAt(hitObject.getEndTime()).kiaiMode)
                    scoreIncrease = toInt(scoreIncrease * toF32(1.2));
            } else {
                if (this.playableBeatmap.controlPoints.effectPointAt(hitObject.startTime).kiaiMode)
                    scoreIncrease = toInt(scoreIncrease * toF32(1.2));
            }

            comboScoreIncrease = scoreIncrease - oldScoreIncrease;
        }

        if (hitObject instanceof Swell || (hitObject instanceof TaikoStrongableHitObject && hitObject.isStrong)) {
            scoreIncrease *= 2;
            comboScoreIncrease *= 2;
        }

        scoreIncrease -= comboScoreIncrease;

        if (addScoreComboMultiplier)
            attributes.comboScore += comboScoreIncrease;

        if (isBonus) {
            this.legacyBonusScore += scoreIncrease;
            this.standardisedBonusScore += Taiko.getBaseScoreForResult(bonusResult);
        } else
            attributes.accuracyScore += scoreIncrease;

        if (increaseCombo)
            this.combo++;

        return attributes;
    }

    /**
     * Computes the minimum legacy interval between hittable ticks of a {@link DrumRoll}, in milliseconds.
     * Starts from `beatLength / 8` (or `beatLength / 6` on beatmap version `>= 8` when `sliderTickRate` is `1.5`, `3`, or `6`),
     * then repeatedly doubles or halves the value until it falls within `[60, 120]` ms.
     *
     * @param drumRoll - Drum roll whose timing point determines the base beat length.
     */
    private getSliderTaikoMinHitDelay(drumRoll: DrumRoll): number {
        const beatLength = this.playableBeatmap.controlPoints.timingPointAt(drumRoll.startTime).beatLength;

        let maxRate = beatLength / 8;

        if (this.playableBeatmap.version >= 8) {
            const sliderTickRate = this.playableBeatmap.difficulty.sliderTickRate;
            if (sliderTickRate === 3 || sliderTickRate === 6 || sliderTickRate === 1.5)
                maxRate = beatLength / 6;
            else
                maxRate = beatLength / 8;
        }

        while (maxRate < 60) {
            maxRate *= 2;
        }
        while (maxRate > 120) {
            maxRate /= 2;
        }

        return maxRate;
    }
}