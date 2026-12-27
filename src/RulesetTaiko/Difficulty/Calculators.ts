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

import {isApplicableToDifficulty} from "../../Interfaces/IApplicableToDifficulty";
import type {Beatmap} from "../../Parse/Beatmap";
import {BeatmapDifficulty} from "../../Parse/Sections/BeatmapDifficulty";
import type {DifficultyAttributes, PerformanceAttributes} from "../../Ruleset/Difficulty/Attributes";
import {DifficultyCalculator, PerformanceCalculator} from "../../Ruleset/Difficulty/Calculators";
import type {DifficultyHitObject} from "../../Ruleset/Difficulty/DifficultyHitObject";
import type {Skill} from "../../Ruleset/Difficulty/Skills/Skill";
import type {Mod} from "../../Ruleset/Mods/Mod";
import {ModClassic} from "../../Ruleset/Mods/ModClassic";
import {ModEasy} from "../../Ruleset/Mods/ModEasy";
import {ModFlashlight} from "../../Ruleset/Mods/ModFlashlight";
import {ModHidden} from "../../Ruleset/Mods/ModHidden";
import {HitResult} from "../../Ruleset/Score/HitResult";
import type {ScoreInfo} from "../../Ruleset/Score/ScoreInfo";
import type {WorkingBeatmap} from "../../Ruleset/WorkingBeatmap";
import {sum} from "../../Utils/Array";
import {toInt} from "../../Utils/ConvertNumber";
import {erf, erfInv, logistic, norm, pow, probabilityNormal, reverseLerp, SQRT2} from "../../Utils/DiffUtils";
import {ModUtils} from "../../Utils/ModUtils";
import {TaikoModRelax} from "../Mods/TaikoModRelax";
import {TaikoHitWindows} from "../Score/TaikoHitWindows";
import {
    TaikoColourDifficultyPreprocessor,
    TaikoRhythmDifficultyPreprocessor
} from "./Preprocessing/DifficultyPreprocessor";
import {TaikoDifficultyHitObject} from "./Preprocessing/TaikoDifficultyHitObject";
import {Colour} from "./Skills/Colour";
import {Reading} from "./Skills/Reading";
import {Rhythm} from "./Skills/Rhythm";
import {Stamina} from "./Skills/Stamina";
import {TaikoDifficultyAttributes, TaikoPerformanceAttributes} from "./TaikoAttributes";

/**
 * Difficulty calculator for osu!taiko beatmaps.
 * Combines rhythm, reading, color, and stamina strain skills into a logarithmic star rating
 * and per-skill difficulty breakdown.
 */
export class TaikoDifficultyCalculator extends DifficultyCalculator {
    private readonly difficulty_multiplier = 0.084375;
    private readonly rhythm_skill_multiplier = 0.77 * this.difficulty_multiplier;
    private readonly reading_skill_multiplier = 0.1 * this.difficulty_multiplier;
    private readonly colour_skill_multiplier = 0.375 * this.difficulty_multiplier;
    private readonly stamina_skill_multiplier = 0.445 * this.difficulty_multiplier;

    private strainLengthBonus: number = 0;
    private patternMultiplier: number = 0;
    private isRelax: boolean = false;
    private isConvert: boolean = false;

    /**
     * Initializes an osu!taiko difficulty calculator (ruleset ID `1`).
     *
     * @param workingBeatmap - Source working beatmap to evaluate.
     */
    constructor(workingBeatmap: WorkingBeatmap) {
        super(workingBeatmap, 1);
    }

    /**
     * Aggregates processed osu!taiko skill results into {@link TaikoDifficultyAttributes}.
     * Combines section peaks across rhythm, reading, color, and stamina skills, applies logarithmic
     * star-rating scaling, and distributes the final star rating proportionally across individual skills.
     *
     * @param beatmap - Playable taiko beatmap being evaluated.
     * @param mods - Cloned mods active for this run.
     * @param skills - Processed {@link Rhythm}, {@link Reading}, {@link Colour}, and {@link Stamina} skill instances.
     */
    protected createDifficultyAttributes(beatmap: Beatmap, mods: Mod[], skills: Skill[]): DifficultyAttributes {
        if (beatmap.hitObjects.length === 0)
            return new TaikoDifficultyAttributes(mods);

        const rhythm = skills.find(s => s instanceof Rhythm)!;
        const reading = skills.find(s => s instanceof Reading)!;
        const colour = skills.find(s => s instanceof Colour)!;
        const stamina = skills
            .filter(s => s instanceof Stamina)
            .find(s => !s.singleColourStamina)!;

        const staminaWithSingleColour = skills
            .filter(s => s instanceof Stamina)
            .find(s => s.singleColourStamina)!;

        const staminaDifficultyValue = stamina.difficultyValue;
        const rhythmSkill = rhythm.difficultyValue * this.rhythm_skill_multiplier;
        const readingSkill = reading.difficultyValue * this.reading_skill_multiplier;
        const colourSkill = colour.difficultyValue * this.colour_skill_multiplier;
        const staminaSkill = staminaDifficultyValue * this.stamina_skill_multiplier;
        const monoStaminaSkill = staminaWithSingleColour.difficultyValue * this.stamina_skill_multiplier;

        const monoStaminaFactor = staminaSkill === 0 ? 1 : pow(monoStaminaSkill / staminaSkill, 5);
        const staminaDifficultStrains = stamina.countTopWeightedStrains(staminaDifficultyValue);

        this.patternMultiplier = pow(staminaSkill * colourSkill, 0.1);
        this.strainLengthBonus = 1 + 0.15 * reverseLerp(staminaDifficultStrains, 1000, 1555);

        const {combinedRating, consistencyFactor} = this.combinedDifficultyValue(rhythm, reading, colour, stamina);

        let starRating = combinedRating * 1.4;
        if (starRating >= 0)
            starRating = 10.43 * Math.log(starRating / 8 + 1);

        const totalSkills = rhythmSkill + readingSkill + colourSkill + staminaSkill;
        const skillRating = totalSkills === 0 ? 0 : starRating / totalSkills;
        const rhythmDifficulty = rhythmSkill * skillRating;
        const readingDifficulty = readingSkill * skillRating;
        const colourDifficulty = colourSkill * skillRating;
        const staminaDifficulty = staminaSkill * skillRating;
        const mechanicalDifficulty = colourDifficulty + staminaDifficulty;

        return new TaikoDifficultyAttributes(
            mods,
            starRating,
            beatmap.maxCombo,
            mechanicalDifficulty,
            rhythmDifficulty,
            readingDifficulty,
            colourDifficulty,
            staminaDifficulty,
            monoStaminaFactor,
            consistencyFactor,
            staminaDifficultStrains
        );
    }

    /**
     * Computes the weighted combined peak strain rating and hit-object strain consistency factor
     * across all four primary skills.
     * Section peaks are combined, sorted descending, and summed with a `0.9` geometric decay weight;
     * consistency is the ratio of mean per-object combined strain to the mean of the top `floor(1 + N / 20)` objects.
     */
    private combinedDifficultyValue(
        rhythm: Rhythm, reading: Reading, colour: Colour, stamina: Stamina
    ): { combinedRating: number, consistencyFactor: number } {

        const peaks = this.combinePeaks(
            rhythm.getCurrentStrainPeaks(),
            reading.getCurrentStrainPeaks(),
            colour.getCurrentStrainPeaks(),
            stamina.getCurrentStrainPeaks()
        );

        if (peaks.length === 0)
            return {combinedRating: 0, consistencyFactor: 0};

        let difficulty = 0;
        let weight = 1;

        for (const strain of peaks.sort((a, b) => b - a)) {
            difficulty += strain * weight;
            weight *= 0.9;
        }

        const hitObjectStrainPeaks = this.combinePeaks(
            rhythm.getObjectDifficulties,
            reading.getObjectDifficulties,
            colour.getObjectDifficulties,
            stamina.getObjectDifficulties
        );

        if (hitObjectStrainPeaks.length === 0)
            return {combinedRating: 0, consistencyFactor: 0};

        const hitObjectStrains = [...hitObjectStrainPeaks]
            .sort((a, b) => b - a)
            .slice(0, toInt(1 + hitObjectStrainPeaks.length / 20));

        const topAverageHitObjectStrain = sum(hitObjectStrains) / hitObjectStrains.length;

        return {
            combinedRating: difficulty,
            consistencyFactor: sum(hitObjectStrainPeaks) / (topAverageHitObjectStrain * hitObjectStrainPeaks.length)
        };
    }

    /**
     * Combines aligned strain arrays from rhythm, reading, color, and stamina skills element-by-element.
     * Applies skill multipliers, `patternMultiplier`, `strainLengthBonus`, Relax color zeroing,
     * and the `1.5x` convert/Relax stamina divisor before combining via nested `L1.5` and `L2` norms.
     */
    private combinePeaks(
        rhythmPeaks: readonly number[], readingPeaks: readonly number[],
        colourPeaks: readonly number[], staminaPeaks: readonly number[]
    ): number[] {
        const combinedPeaks: number[] = [];

        for (let i = 0; i < colourPeaks.length; i++) {
            const rhythmPeak = rhythmPeaks[i] * this.rhythm_skill_multiplier * this.patternMultiplier;
            const readingPeak = readingPeaks[i] * this.reading_skill_multiplier;
            const colourPeak = this.isRelax ? 0 : colourPeaks[i] * this.colour_skill_multiplier;

            let staminaPeak = staminaPeaks[i] * this.stamina_skill_multiplier * this.strainLengthBonus;
            staminaPeak /= this.isConvert || this.isRelax ? 1.5 : 1;

            const peak = norm(2, norm(1.5, colourPeak, staminaPeak), rhythmPeak, readingPeak);

            if (peak > 0)
                combinedPeaks.push(peak);
        }

        return combinedPeaks;
    }

    /**
     * Builds {@link TaikoDifficultyHitObject} wrappers starting from the third hit object (`index = 2`),
     * partitions center, rim, and note references, and runs color and rhythm preprocessors.
     *
     * @param beatmap - Playable taiko beatmap being evaluated.
     * @param mods - Cloned mods used to determine playback clock rate.
     */
    protected createDifficultyHitObjects(beatmap: Beatmap, mods: Mod[]): DifficultyHitObject[] {
        const objects: DifficultyHitObject[] = [];
        const centreObjects: TaikoDifficultyHitObject[] = [];
        const rimObjects: TaikoDifficultyHitObject[] = [];
        const noteObjects: TaikoDifficultyHitObject[] = [];

        const clockRate = ModUtils.calculateRateWithMods(mods);

        for (let i = 2; i < beatmap.hitObjects.length; i++) {
            objects.push(new TaikoDifficultyHitObject(
                beatmap.hitObjects[i],
                beatmap.hitObjects[i - 1],
                clockRate,
                objects,
                objects.length,
                centreObjects,
                rimObjects,
                noteObjects,
                beatmap.controlPoints,
                beatmap.difficulty.sliderMultiplier
            ));
        }

        TaikoColourDifficultyPreprocessor.processAndAssign(objects);
        TaikoRhythmDifficultyPreprocessor.processAndAssign(noteObjects);

        return objects;
    }

    /**
     * Creates the five osu!taiko difficulty skills: {@link Rhythm}, {@link Reading}, {@link Colour},
     * standard {@link Stamina}, and single-color {@link Stamina}.
     * Also records whether the beatmap is an osu!standard convert (`ruleset.ID === 0`) or uses {@link TaikoModRelax}.
     *
     * @param beatmap - Playable taiko beatmap being evaluated.
     * @param mods - Cloned mods active for this run.
     */
    protected createSkills(beatmap: Beatmap, mods: Mod[]): Skill[] {
        this.isConvert = beatmap.beatmapInfo.ruleset.ID === 0;
        this.isRelax = mods.some(m => m instanceof TaikoModRelax);

        return [
            new Rhythm(mods),
            new Reading(mods),
            new Colour(mods),
            new Stamina(mods, false, this.isConvert),
            new Stamina(mods, true, this.isConvert)
        ];
    }
}

/** Performance point (pp) calculator for osu!taiko scores, combining difficulty pp and estimated unstable-rate accuracy pp. */
export class TaikoPerformanceCalculator extends PerformanceCalculator {
    private countGreat: number = 0;
    private countOk: number = 0;
    private countMeh: number = 0;
    private countMiss: number = 0;
    private estimatedUnstableRate?: number;
    private clockRate: number = 0;
    private greatHitWindow: number = 0;
    private totalDifficultHits: number = 0;

    private get totalHits(): number {
        return this.countGreat + this.countOk + this.countMeh + this.countMiss;
    }

    /**
     * Computes {@link TaikoPerformanceAttributes} from a score's hit judgements and precomputed {@link TaikoDifficultyAttributes}.
     * Derives the clock-rate-adjusted Great hit window, estimates unstable rate from the Great-hit ratio,
     * scales effective difficult hit count by {@link TaikoDifficultyAttributes.consistencyFactor}, and combines
     * scaled difficulty (`1.08x`) and accuracy (`1.1x`) pp values.
     *
     * @param score - Score statistics, mods, and beatmap metadata to evaluate.
     * @param attributes - Precomputed {@link TaikoDifficultyAttributes} for the beatmap and mod combination.
     */
    protected override createPerformanceAttributes(
        score: ScoreInfo, attributes: DifficultyAttributes
    ): PerformanceAttributes {
        const taikoAttributes = attributes as TaikoDifficultyAttributes;
        const mods = score.mods;

        this.countGreat = score.statistics.get(HitResult.Great) ?? 0;
        this.countOk = score.statistics.get(HitResult.Ok) ?? 0;
        this.countMeh = score.statistics.get(HitResult.Meh) ?? 0;

        const misses = score.statistics.get(HitResult.Miss);
        this.countMiss = misses !== undefined
            ? Math.max(0, misses)
            : 0;

        this.clockRate = ModUtils.calculateRateWithMods(mods);

        const difficulty = new BeatmapDifficulty().copyFrom(score.beatmapInfo.difficulty);

        for (const mod of mods.filter(m => isApplicableToDifficulty(m)))
            mod.applyToDifficulty(difficulty);

        const hitWindows = new TaikoHitWindows();
        hitWindows.setDifficulty(difficulty.overallDifficulty);

        this.greatHitWindow = hitWindows.windowFor(HitResult.Great) / this.clockRate;
        this.estimatedUnstableRate = this.countGreat === 0 || this.greatHitWindow <= 0
            ? undefined
            : this.computeDeviationUpperBound(this.countGreat / this.totalHits) * 10;

        this.totalDifficultHits = this.totalHits * taikoAttributes.consistencyFactor;

        const isConvert = score.beatmapInfo.ruleset.ID !== 1;
        const isClassic = mods.some(m => m instanceof ModClassic);

        const difficultyValue = this.computeDifficultyValue(mods, taikoAttributes, isConvert, isClassic) * 1.08;
        const accuracyValue = this.computeAccuracyValue(mods, taikoAttributes, isConvert) * 1.1;

        return new TaikoPerformanceAttributes(
            difficultyValue + accuracyValue,
            difficultyValue,
            accuracyValue,
            this.estimatedUnstableRate
        );
    }

    /**
     * Computes difficulty pp from star rating, applying a rhythm instability penalty,
     * piecewise power scaling, high-star and length bonuses, miss decay, Hidden/Easy/Classic and Flashlight modifiers,
     * and an error-function accuracy factor shifted by {@link TaikoDifficultyAttributes.monoStaminaFactor}.
     * Returns `0` when unstable rate is unavailable or no difficult hits exist.
     */
    private computeDifficultyValue(
        mods: Mod[], attributes: TaikoDifficultyAttributes, isConvert: boolean, isClassic: boolean
    ): number {
        if (this.estimatedUnstableRate === undefined || this.totalDifficultHits === 0)
            return 0;

        const rhythmExpectedUnstableRate = this.computeDeviationUpperBound(1) * 10;
        const rhythmMaximumUnstableRate = this.computeDeviationUpperBound(0.8) * 10;
        const rhythmFactor = reverseLerp(
            attributes.rhythmDifficulty / attributes.starRating, 0.15, 0.4
        );
        const rhythmPenalty = 1 - logistic(
            this.estimatedUnstableRate,
            (rhythmExpectedUnstableRate + rhythmMaximumUnstableRate) / 2,
            10 / (rhythmMaximumUnstableRate - rhythmExpectedUnstableRate),
            0.25 * pow(rhythmFactor, 3)
        );
        const baseDifficulty = 5 * Math.max(1, attributes.starRating * rhythmPenalty / 0.11) - 4;

        let difficultyValue = Math.min(
            pow(baseDifficulty, 3) / 69052.51,
            pow(baseDifficulty, 2.25) / 1250
        );
        difficultyValue *= 1 + 0.10 * Math.max(0, attributes.starRating - 10);

        const lengthBonus = 1 + 0.25 * this.totalDifficultHits / (this.totalDifficultHits + 4000);
        difficultyValue *= lengthBonus;

        const missPenalty = 0.97 + 0.03 * this.totalDifficultHits / (this.totalDifficultHits + 1500);
        difficultyValue *= pow(missPenalty, this.countMiss);

        if (mods.some(m => m instanceof ModHidden)) {
            let hiddenBonus = isConvert ? 0.025 : 0.1;

            if (!mods.some(m => m instanceof ModFlashlight)) {
                if (!isClassic)
                    hiddenBonus *= 0.2;

                if (mods.some(m => m instanceof ModEasy) && isClassic)
                    hiddenBonus *= 0.5;
            }

            difficultyValue *= 1 + hiddenBonus;
        }

        if (mods.some(m => m instanceof ModFlashlight))
            difficultyValue *= Math.max(1, 1.05 - Math.min(attributes.monoStaminaFactor / 50, 1) * lengthBonus);

        const monoAccuracyScalingShift = 500 - 100 * (attributes.monoStaminaFactor * 3);

        return difficultyValue * pow(
            probabilityNormal(monoAccuracyScalingShift, this.estimatedUnstableRate),
            2 + attributes.monoStaminaFactor
        );
    }

    /**
     * Computes accuracy pp from the estimated unstable rate, scaled by star rating, effective length,
     * a `1.075x` Hidden bonus on non-converts, and an extra memory length bonus for Hidden + Flashlight on non-converts.
     * Returns `0` when unstable rate is unavailable or the Great hit window is non-positive.
     */
    private computeAccuracyValue(mods: Mod[], attributes: TaikoDifficultyAttributes, isConvert: boolean): number {
        if (this.estimatedUnstableRate === undefined || this.greatHitWindow <= 0)
            return 0;

        let accuracyValue = 470 * pow(0.9885, this.estimatedUnstableRate);
        accuracyValue *= 1 + pow(50 / this.estimatedUnstableRate, 2) *
            pow(attributes.starRating, 2.8) / 600;

        if (mods.some(m => m instanceof ModHidden) && !isConvert)
            accuracyValue *= 1.075;

        accuracyValue *= 1 + 0.3 * this.totalDifficultHits / (this.totalDifficultHits + 4000);

        if (
            mods.some(m => m instanceof ModFlashlight)
            && mods.some(m => m instanceof ModHidden)
            && !isConvert
        ) {
            const memoryLengthBonus = Math.min(1.15, pow(this.totalHits / 1500, 0.3));
            accuracyValue *= Math.max(1, 1.05 * memoryLengthBonus);
        }

        return accuracyValue;
    }

    /**
     * Estimates an upper bound on timing standard deviation (in milliseconds) from the clock-rate-adjusted Great hit window
     * and the 99% one-sided Wilson score lower bound (`z ≈ 2.32635`) of `accuracy` across total hits.
     *
     * @param accuracy - Observed or reference Great-hit proportion in `[0, 1]`.
     */
    private computeDeviationUpperBound(accuracy: number): number {
        const z = 2.32634787404;

        const n = this.totalHits;
        const p = accuracy;
        const pLowerBound = (n * p + z * z / 2) /
            (n + z * z) - z /
            (n + z * z) * Math.sqrt(n * p * (1 - p) + z * z / 4);

        return this.greatHitWindow / (SQRT2 * erfInv(pLowerBound));
    }
}