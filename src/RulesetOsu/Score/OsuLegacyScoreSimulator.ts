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
import {LegacyScoreAttributes} from "../../Ruleset/Score/Legacy";
import type {WorkingBeatmap} from "../../Ruleset/WorkingBeatmap";
import {sum} from "../../Utils/Array";
import {toInt} from "../../Utils/ConvertNumber";
import {roundHalfEven} from "../../Utils/MathUtils";
import {RulesetExtensions} from "../../Utils/RulesetExtensions";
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
import {HitCircle} from "../Objects/OsuHitObject";
import {Slider, SliderHeadCircle, SliderRepeat, SliderTailCircle, SliderTick} from "../Objects/Slider";
import {Spinner, SpinnerBonusTick, SpinnerTick} from "../Objects/Spinner";
import {Osu} from "../Osu";

/** Simulates classic osu!standard ScoreV1 play outcomes to determine maximum legacy accuracy, combo, and bonus score attributes. */
export class OsuLegacyScoreSimulator implements ILegacyScoreSimulator {
    private legacyBonusScore: number = 0;
    private standardisedBonusScore: number = 0;
    private combo: number = 0;
    private scoreMultiplier: number = 0;

    /**
     * Simulates a perfect play across `playableBeatmap` using the legacy difficulty multiplier derived from
     * `workingBeatmap`'s object count and drain length, returning simulated combo, accuracy, and bonus score attributes.
     *
     * @param workingBeatmap - Source working beatmap used for base difficulty, object count, and break/drain length.
     * @param playableBeatmap - Converted, mod-applied beatmap whose hit objects are simulated in sequence.
     */
    public simulate(workingBeatmap: WorkingBeatmap, playableBeatmap: Beatmap): LegacyScoreAttributes {
        this.legacyBonusScore = 0;
        this.standardisedBonusScore = 0;
        this.combo = 0;

        const baseBeatmap = workingBeatmap.beatmap;

        let countNormal = 0;
        let countSlider = 0;
        let countSpinner = 0;

        for (const hitObject of baseBeatmap.hitObjects) {
            if (isHasPath(hitObject))
                countSlider++;
            else if (isHasDuration(hitObject))
                countSpinner++;
            else
                countNormal++;
        }

        const objectLength = countNormal + countSlider + countSpinner;

        let drainLength = 0;
        if (baseBeatmap.hitObjects.length > 0) {
            const breakLength = sum(baseBeatmap.breaks,
                b => toInt(roundHalfEven(b.endTime)) - toInt(roundHalfEven(b.startTime))
            );

            drainLength = toInt((
                toInt(roundHalfEven(baseBeatmap.hitObjects.at(-1)!.startTime)) -
                toInt(roundHalfEven(baseBeatmap.hitObjects[0].startTime)) -
                breakLength
            ) / 1000);
        }

        this.scoreMultiplier = RulesetExtensions.calculateDifficultyPeppyStars(
            baseBeatmap.difficulty, objectLength, drainLength
        );

        let attributes = new LegacyScoreAttributes();
        for (const hitObject of playableBeatmap.hitObjects)
            attributes = this.simulateHit(hitObject, attributes);

        attributes.bonusScoreRatio = this.legacyBonusScore === 0
            ? 0
            : this.standardisedBonusScore / this.legacyBonusScore;

        attributes.bonusScore = this.legacyBonusScore;
        attributes.maxCombo = this.combo;

        return attributes;
    }

    /**
     * Calculates the combined legacy osu!standard mod score multiplier for `mods`,
     * applying ScoreV2-specific overrides for NoFail, HardRock, and DoubleTime/Nightcore,
     * and returning `0` when Relax or Autopilot is present.
     *
     * @param mods - Active mods applied to the play.
     */
    public getLegacyScoreMultiplier(mods: Mod[]): number {
        const scoreV2 = mods.some(m => m instanceof ModScoreV2);

        let multiplier = 1;
        for (const mod of mods) {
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

    /** Recursively simulates legacy ScoreV1 scoring, combo progression, and spinner rotation ticks for a single hit object and its nested children. */
    private simulateHit(hitObject: HitObject, attributes: LegacyScoreAttributes): LegacyScoreAttributes {
        let increaseCombo = true;
        let addScoreComboMultiplier = false;
        let isBonus = false;
        let bonusHitResult = HitResult.None;
        let scoreIncrease = 0;

        if (
            hitObject instanceof SliderHeadCircle ||
            hitObject instanceof SliderTailCircle ||
            hitObject instanceof SliderRepeat
        )
            scoreIncrease = 30;
        else if (hitObject instanceof SliderTick)
            scoreIncrease = 10;
        else if (hitObject instanceof SpinnerBonusTick) {
            scoreIncrease = 1100;
            increaseCombo = false;
            isBonus = true;
            bonusHitResult = HitResult.LargeBonus;
        } else if (hitObject instanceof SpinnerTick) {
            scoreIncrease = 100;
            increaseCombo = false;
            isBonus = true;
            bonusHitResult = HitResult.SmallBonus;
        } else if (hitObject instanceof HitCircle) {
            scoreIncrease = 300;
            addScoreComboMultiplier = true;
        } else if (hitObject instanceof Slider) {
            for (const nested of hitObject.nestedHitObjects)
                attributes = this.simulateHit(nested, attributes);

            scoreIncrease = 300;
            increaseCombo = false;
            addScoreComboMultiplier = true;
        } else if (hitObject instanceof Spinner) {
            const maximum_rotations_per_second = 477 / 60;
            const minimum_rotations_per_second = 3;

            const secondsDuration = hitObject.duration / 1000;
            const totalHalfSpinsPossible = toInt(secondsDuration * maximum_rotations_per_second * 2);
            const halfSpinsRequiredForCompletion = toInt(secondsDuration * minimum_rotations_per_second);
            const halfSpinsRequiredBeforeBonus = halfSpinsRequiredForCompletion + 3;

            for (let i = 0; i <= totalHalfSpinsPossible; i++) {
                if (i > halfSpinsRequiredBeforeBonus && (i - halfSpinsRequiredBeforeBonus) % 2 === 0)
                    attributes = this.simulateHit(new SpinnerBonusTick(), attributes);
                else if (i > 1 && i % 2 === 0)
                    attributes = this.simulateHit(new SpinnerTick(), attributes);
            }

            scoreIncrease = 300;
            addScoreComboMultiplier = true;
        }

        if (addScoreComboMultiplier)
            attributes.comboScore += toInt(
                Math.max(0, this.combo - 1) * (scoreIncrease / 25 * this.scoreMultiplier)
            );

        if (isBonus) {
            this.legacyBonusScore += scoreIncrease;
            this.standardisedBonusScore += Osu.getBaseScoreForResult(bonusHitResult);
        } else
            attributes.accuracyScore += scoreIncrease;

        if (increaseCombo)
            this.combo++;

        return attributes;
    }
}