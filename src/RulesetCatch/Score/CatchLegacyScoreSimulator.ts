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
import {toInt} from "../../Utils/ConvertNumber";
import {roundHalfEven} from "../../Utils/MathUtils";
import {RulesetExtensions} from "../../Utils/RulesetExtensions";
import {Catch} from "../Catch";
import {CatchModDaycore} from "../Mods/CatchModDaycore";
import {CatchModDoubleTime} from "../Mods/CatchModDoubleTime";
import {CatchModEasy} from "../Mods/CatchModEasy";
import {CatchModFlashlight} from "../Mods/CatchModFlashlight";
import {CatchModHalfTime} from "../Mods/CatchModHalfTime";
import {CatchModHardRock} from "../Mods/CatchModHardRock";
import {CatchModHidden} from "../Mods/CatchModHidden";
import {CatchModNightcore} from "../Mods/CatchModNightcore";
import {CatchModNoFail} from "../Mods/CatchModNoFail";
import {CatchModRelax} from "../Mods/CatchModRelax";
import {Banana, BananaShower} from "../Objects/BananaShower";
import {Droplet, TinyDroplet} from "../Objects/Droplet";
import {JuiceStream} from "../Objects/JuiceStream";
import {Fruit} from "../Objects/PalpableCatchHitObject";

/** Simulates osu!stable scoring attributes and legacy mod score multipliers for osu!catch beatmaps. */
export class CatchLegacyScoreSimulator implements ILegacyScoreSimulator {
    private legacyBonusScore: number = 0;
    private standardisedBonusScore: number = 0;
    private combo: number = 0;
    private scoreMultiplier: number = 0;

    /**
     * Simulates a full perfect play across `playableBeatmap` to compute legacy accuracy score,
     * combo score (scaled by the peppy-star difficulty multiplier from `workingBeatmap`), bonus score,
     * standardised-to-legacy bonus ratio, and maximum combo.
     *
     * @param workingBeatmap - Source working beatmap used to compute object count, drain length, and legacy difficulty multiplier.
     * @param playableBeatmap - Converted, mod-applied osu!catch beatmap to simulate.
     */
    simulate(workingBeatmap: WorkingBeatmap, playableBeatmap: Beatmap): LegacyScoreAttributes {
        this.legacyBonusScore = 0;
        this.standardisedBonusScore = 0;
        this.combo = 0;

        const beatmap = workingBeatmap.beatmap;

        let countNormal = 0;
        let countSlider = 0;
        let countSpinner = 0;

        for (const hitObject of beatmap.hitObjects) {
            if (isHasPath(hitObject))
                countSlider++;
            else if (isHasDuration(hitObject))
                countSpinner++;
            else
                countNormal++;
        }

        const objectCount = countNormal + countSlider + countSpinner;
        let drainLength = 0;

        if (beatmap.hitObjects.length > 0) {
            const breakLength = sum(beatmap.breaks,
                b => toInt(roundHalfEven(b.endTime)) - toInt(roundHalfEven(b.startTime))
            );

            drainLength = toInt((
                toInt(roundHalfEven(beatmap.hitObjects.at(-1)!.startTime)) -
                toInt(roundHalfEven(beatmap.hitObjects[0].startTime)) -
                breakLength
            ) / 1000);
        }

        this.scoreMultiplier = RulesetExtensions.calculateDifficultyPeppyStars(
            beatmap.difficulty, objectCount, drainLength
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
     * Computes osu!stable's combined legacy score multiplier for osu!catch mods (`0` if {@link CatchModRelax}
     * is active; ScoreV2 neutralizes {@link CatchModNoFail} and {@link CatchModHidden}).
     *
     * @param mods - Active mods applied to the score.
     * @param _difficulty - Pre-conversion difficulty metrics (unused in osu!catch).
     */
    getLegacyScoreMultiplier(mods: Mod[], _difficulty: LegacyBeatmapConversionDifficultyInfo): number {
        const scoreV2 = mods.some(m => m instanceof ModScoreV2);

        let multiplier = 1;
        for (const mod of mods) {
            if (mod instanceof CatchModNoFail)
                multiplier *= scoreV2 ? 1 : 0.5;

            else if (mod instanceof CatchModEasy)
                multiplier *= 0.5;

            else if (
                mod instanceof CatchModHalfTime
                || mod instanceof CatchModDaycore
            )
                multiplier *= 0.3;

            else if (mod instanceof CatchModHidden)
                multiplier *= scoreV2 ? 1 : 1.06;

            else if (
                mod instanceof CatchModHardRock
                || mod instanceof CatchModFlashlight
            )
                multiplier *= 1.12;

            else if (
                mod instanceof CatchModDoubleTime
                || mod instanceof CatchModNightcore
            )
                multiplier *= 1.06;

            else if (mod instanceof CatchModRelax)
                return 0;
        }

        return multiplier;
    }

    /**
     * Accumulates legacy accuracy, combo, and bonus score for a single hit object (recursing into
     * nested objects of {@link JuiceStream} and {@link BananaShower}) and updates running combo.
     */
    private simulateHit(hitObject: HitObject, attributes: LegacyScoreAttributes): LegacyScoreAttributes {
        let increaseCombo = true;
        let addScoreComboMultiplier = false;
        let isBonus = false;
        let bonusResult = HitResult.None;
        let scoreIncrease = 0;

        if (hitObject instanceof TinyDroplet) {
            scoreIncrease = 10;
            increaseCombo = false;
        } else if (hitObject instanceof Droplet)
            scoreIncrease = 100;
        else if (hitObject instanceof Fruit) {
            scoreIncrease = 300;
            addScoreComboMultiplier = true;
        } else if (hitObject instanceof Banana) {
            scoreIncrease = 1100;
            increaseCombo = false;
            isBonus = true;
            bonusResult = HitResult.LargeBonus;
        } else if (hitObject instanceof JuiceStream) {
            for (const nested of hitObject.nestedHitObjects)
                attributes = this.simulateHit(nested, attributes);

            return attributes;
        } else if (hitObject instanceof BananaShower) {
            for (const nested of hitObject.nestedHitObjects)
                attributes = this.simulateHit(nested, attributes);

            return attributes;
        }

        if (addScoreComboMultiplier)
            attributes.comboScore += toInt(
                Math.max(0, this.combo - 1) * (scoreIncrease / 25 * this.scoreMultiplier)
            );

        if (isBonus) {
            this.legacyBonusScore += scoreIncrease;
            this.standardisedBonusScore += Catch.getBaseScoreForResult(bonusResult);
        } else
            attributes.accuracyScore += scoreIncrease;

        if (increaseCombo)
            this.combo++;

        return attributes;
    }
}