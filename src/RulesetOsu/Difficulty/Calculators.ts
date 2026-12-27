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
import {ModScoreV2} from "../../Ruleset/Mods/ModScoreV2";
import type {HitObject} from "../../Ruleset/Objects/HitObject.ts";
import {HitResult} from "../../Ruleset/Score/HitResult";
import type {ScoreInfo} from "../../Ruleset/Score/ScoreInfo";
import type {WorkingBeatmap} from "../../Ruleset/WorkingBeatmap";
import {toInt} from "../../Utils/ConvertNumber";
import {
    erfInv,
    logistic,
    norm,
    pow,
    probabilityNormal,
    reverseLerp,
    SQRT2,
    smoothstep
} from "../../Utils/DiffUtils";
import {calculateDifficultyPeppyStars, calculateNestedScorePerObject} from "../../Utils/LegacyScoreUtils";
import {clamp, lerp} from "../../Utils/MathUtils";
import {ModUtils} from "../../Utils/ModUtils";
import {OsuModAutopilot} from "../Mods/OsuModAutopilot";
import {OsuModBlinds} from "../Mods/OsuModBlinds";
import {OsuModClassic} from "../Mods/OsuModClassic";
import {OsuModFlashlight} from "../Mods/OsuModFlashlight";
import {OsuModNoFail} from "../Mods/OsuModNoFail";
import {OsuModRelax} from "../Mods/OsuModRelax";
import {OsuModSpunOut} from "../Mods/OsuModSpunOut";
import {OsuModTraceable} from "../Mods/OsuModTraceable";
import {HitCircle, OsuHitObject} from "../Objects/OsuHitObject";
import {Slider} from "../Objects/Slider";
import {Spinner} from "../Objects/Spinner";
import {OsuHitWindows} from "../Score/OsuHitWindows";
import {OsuLegacyScoreMissCalculator} from "../Score/OsuLegacyScoreMissCalculator";
import {OsuLegacyScoreSimulator} from "../Score/OsuLegacyScoreSimulator";
import {OsuDifficultyAttributes, OsuPerformanceAttributes} from "./OsuAttributes";
import {OsuDifficultyHitObject} from "./OsuDifficultyHitObject";
import {Aim} from "./Skills/Aim";
import {Flashlight} from "./Skills/Flashlight";
import {Reading} from "./Skills/Reading";
import {Speed} from "./Skills/Speed";

/** Calculates star rating and {@link OsuDifficultyAttributes} for osu!standard beatmaps. */
export class OsuDifficultyCalculator extends DifficultyCalculator {
    /**
     * Initializes an osu!standard difficulty calculator for `beatmap` (legacy ruleset ID `0`).
     *
     * @param beatmap - Working beatmap to evaluate.
     */
    constructor(beatmap: WorkingBeatmap) {
        super(beatmap, 0);
    }

    /**
     * Combines reading and flashlight difficulty (or performance) values into a single cognition metric
     * using {@link OsuPerformanceCalculator.performance_norm_exponent}, scaling flashlight down
     * proportionally (clamped to `[0.25, 1]`) when it is lower than reading.
     *
     * @param reading - Reading difficulty or performance component.
     * @param flashlight - Flashlight difficulty or performance component.
     */
    public static sumCognitionDifficulty(reading: number, flashlight: number): number {
        if (reading <= 0)
            return flashlight;

        if (flashlight <= 0)
            return reading;

        return norm(
            OsuPerformanceCalculator.performance_norm_exponent,
            reading, flashlight * clamp(flashlight / reading, 0.25, 1)
        );
    }

    /**
     * Aggregates processed aim (with and without sliders), speed, reading, and optional flashlight skills
     * along with legacy score simulation metrics into an {@link OsuDifficultyAttributes} instance.
     *
     * @param beatmap - Playable osu!standard beatmap.
     * @param mods - Cloned mods active for this calculation.
     * @param skills - Skills produced by {@link createSkills} after processing all difficulty objects.
     */
    protected override createDifficultyAttributes(
        beatmap: Beatmap, mods: Mod[], skills: Skill[]
    ): DifficultyAttributes {
        const aim = skills
            .filter(s => s instanceof Aim)
            .find(a => a.includeSliders)!;

        const aimWithoutSliders = skills
            .filter(s => s instanceof Aim)
            .find(a => !a.includeSliders)!;

        const speed = skills.find(s => s instanceof Speed)!;
        const flashlight = skills.find(s => s instanceof Flashlight);
        const reading = skills.find(s => s instanceof Reading)!;

        if (beatmap.hitObjects.length === 0) {
            const attributes = new OsuDifficultyAttributes(mods);
            attributes.flashlightDifficulty = flashlight !== undefined ? 0 : undefined;

            return attributes;
        }

        const aimDifficultyValue = aim.difficultyValue;
        const aimNoSlidersDifficultyValue = aimWithoutSliders.difficultyValue;
        const speedDifficultyValue = speed.difficultyValue;
        const readingDifficultyValue = reading.difficultyValue;

        const aimDifficultStrainCount = aim.countTopWeightedStrains(aimDifficultyValue);
        const speedDifficultStrainCount = speed.countTopWeightedObjectDifficulties(speedDifficultyValue);
        const readingDifficultNoteCount = reading.countTopWeightedObjectDifficulties(readingDifficultyValue);

        const speednotes = speed.relevantObjectCount;
        const aimNoSlidersTopWeightedSliderCount = aimWithoutSliders.countTopWeightedSliders(
            aimNoSlidersDifficultyValue
        );
        const aimNoSlidersDifficultStrainCount = aimWithoutSliders.countTopWeightedStrains(
            aimNoSlidersDifficultyValue
        );
        const aimTopWeightedSliderFactor = aimNoSlidersTopWeightedSliderCount /
            Math.max(1, aimNoSlidersDifficultStrainCount - aimNoSlidersTopWeightedSliderCount);

        const speedTopWeightedSliderCount = speed.countTopWeightedSliders(speedDifficultyValue);
        const speedTopWeightedSliderFactor = speedTopWeightedSliderCount /
            Math.max(1, speedDifficultStrainCount - speedTopWeightedSliderCount);

        const difficultSliders = aim.difficultySliders;

        let hitCircles = 0;
        let sliders = 0;
        let spinners = 0;
        for (const hitObject of beatmap.hitObjects) {
            if (hitObject instanceof HitCircle)
                hitCircles++;

            else if (hitObject instanceof Slider)
                sliders++;

            else if (hitObject instanceof Spinner)
                spinners++;
        }

        const totalHits = beatmap.hitObjects.length;

        const aimRating = this.calculateAimDifficultyRating(aimDifficultyValue);
        const aimNoSlidersRating = this.calculateAimDifficultyRating(aimNoSlidersDifficultyValue);
        const speedRating = this.calculateDifficultyRating(speedDifficultyValue);
        const readingRating = this.calculateDifficultyRating(readingDifficultyValue);
        const flashlightRating = flashlight !== undefined
            ? this.calculateDifficultyRating(flashlight.difficultyValue)
            : undefined;

        const sliderFactor = aimDifficultyValue > 0 ? aimNoSlidersRating / aimRating : 1;

        const sliderNestedScorePerObject = calculateNestedScorePerObject(beatmap, totalHits);
        const legacyScoreBaseMultiplier = calculateDifficultyPeppyStars(this.workingBeatmap.beatmap);
        const scoreAttributes = new OsuLegacyScoreSimulator().simulate(this.workingBeatmap, beatmap);

        const baseAimPerformance = OsuPerformanceCalculator.difficultyToPerformance(aimRating);
        const baseSpeedPerformance = OsuPerformanceCalculator.difficultyToPerformance(speedRating);
        const baseReadingPerformance = OsuPerformanceCalculator.difficultyToPerformance(readingRating);
        const baseFlashlightPerformance = flashlightRating !== undefined
            ? Flashlight.difficultyToPerformance(flashlightRating)
            : 0;

        const baseCognitionPerformance = OsuDifficultyCalculator.sumCognitionDifficulty(
            baseReadingPerformance, baseFlashlightPerformance
        );
        const basePerformance = norm(
            OsuPerformanceCalculator.performance_norm_exponent,
            baseAimPerformance, baseSpeedPerformance, baseCognitionPerformance
        );
        const starRating = Math.cbrt(basePerformance * OsuPerformanceCalculator.performance_base_multiplier);

        return new OsuDifficultyAttributes(
            mods,
            starRating,
            beatmap.maxCombo,
            aimRating,
            difficultSliders,
            speedRating,
            speednotes,
            flashlightRating,
            readingRating,
            sliderFactor,
            aimTopWeightedSliderFactor,
            speedTopWeightedSliderFactor,
            aimDifficultStrainCount,
            speedDifficultStrainCount,
            readingDifficultNoteCount,
            sliderNestedScorePerObject,
            legacyScoreBaseMultiplier,
            scoreAttributes.comboScore,
            hitCircles,
            sliders,
            spinners
        );
    }

    /**
     * Builds clock-rate-adjusted {@link OsuDifficultyHitObject} instances for consecutive hit object pairs
     * starting from index `1`.
     *
     * @param beatmap - Playable osu!standard beatmap.
     * @param mods - Cloned mods active for this calculation.
     */
    protected override createDifficultyHitObjects(beatmap: Beatmap, mods: Mod[]): DifficultyHitObject[] {
        const objects: DifficultyHitObject[] = [];
        const clockRate = ModUtils.calculateRateWithMods(mods);

        let previous: HitObject | undefined;
        if (!(beatmap.hitObjects[0] instanceof Spinner) || beatmap.hitObjects[0].spinsRequired > 0)
            previous = beatmap.hitObjects[0];

        for (let i = 1; i < beatmap.hitObjects.length; i++) {
            const current = beatmap.hitObjects[i];

            if (current instanceof Spinner && current.spinsRequired <= 0)
                continue;

            if (previous !== undefined)
                objects.push(new OsuDifficultyHitObject(
                    current,
                    previous,
                    clockRate,
                    objects,
                    objects.length
                ));

            previous = current;
        }

        return objects;
    }

    /**
     * Instantiates the osu!standard skill suite: {@link Aim} (both with and without sliders),
     * {@link Speed}, {@link Reading}, and {@link Flashlight} when {@link OsuModFlashlight} is active.
     *
     * @param beatmap - Playable osu!standard beatmap.
     * @param mods - Cloned mods active for this calculation.
     */
    protected override createSkills(beatmap: Beatmap, mods: Mod[]): Skill[] {
        const skills: Skill[] = [
            new Aim(mods, true),
            new Aim(mods, false),
            new Speed(mods),
            new Reading(mods)
        ];

        if (mods.some(m => m instanceof OsuModFlashlight))
            skills.push(new Flashlight(mods, beatmap.hitObjects.length));

        return skills;
    }

    private calculateAimDifficultyRating(value: number): number {
        return pow(value, 0.64) * 0.02105;
    }

    private calculateDifficultyRating(value: number): number {
        return Math.sqrt(value) * 0.0675;
    }
}

/** Calculates performance points (pp) and mistake estimates ({@link OsuPerformanceAttributes}) for osu!standard scores. */
export class OsuPerformanceCalculator extends PerformanceCalculator {
    /** Global scaling multiplier applied to combined osu!standard performance points (`1.12`). */
    public static readonly performance_base_multiplier = 1.12;
    /** Minkowski norm exponent used to combine aim, speed, accuracy, and cognition components (`1.1`). */
    public static readonly performance_norm_exponent = 1.1;

    private usingClassicSliderAccuracy: boolean = false;
    private usingScoreV2: boolean = false;
    private accuracy: number = 0;
    private scoreMaxCombo: number = 0;
    private countGreat: number = 0;
    private countOk: number = 0;
    private countMeh: number = 0;
    private countMiss: number = 0;
    private countSliderTickMiss: number = 0;
    private countSliderEndsDropped: number = 0;
    private effectiveMissCount: number = 0;
    private clockRate: number = 0;
    private greatHitWindow: number = 0;
    private okHitWindow: number = 0;
    private mehHitWindow: number = 0;
    private overallDifficulty: number = 0;
    private approachRate: number = 0;
    private drainRate: number = 0;
    private speedDeviation?: number;
    private aimEstimatedSliderBreaks: number = 0;
    private speedEstimatedSliderBreaks: number = 0;

    /**
     * Converts a skill difficulty rating into its base performance point value (`4 * difficulty^3`).
     *
     * @param difficulty - Skill rating to convert.
     */
    public static difficultyToPerformance(difficulty: number): number {
        return 4 * pow(difficulty, 3);
    }

    private get totalHits(): number {
        return this.countGreat + this.countOk + this.countMeh + this.countMiss;
    }

    private get totalSuccessfulHits(): number {
        return this.countGreat + this.countOk + this.countMeh;
    }

    private get totalImperfectHits(): number {
        return this.countOk + this.countMeh + this.countMiss;
    }

    /**
     * Evaluates osu!standard performance points across aim, speed, accuracy, reading, and flashlight,
     * incorporating rate-adjusted difficulty stats, combo/legacy-score miss estimation, estimated slider breaks,
     * and mod-specific multipliers.
     *
     * @param score - Score statistics, combo, accuracy, and active mods.
     * @param attributes - Precomputed {@link OsuDifficultyAttributes} for the beatmap and mod combination.
     */
    protected override createPerformanceAttributes(score: ScoreInfo, attributes: DifficultyAttributes): PerformanceAttributes {
        const osuAttributes = attributes as OsuDifficultyAttributes;
        const mods = score.mods;

        this.aimEstimatedSliderBreaks = 0;
        this.speedEstimatedSliderBreaks = 0;
        this.usingClassicSliderAccuracy = mods
            .filter(m => m instanceof OsuModClassic)
            .some(m => m.noSliderHeadAccuracy);

        this.usingScoreV2 = mods.some(m => m instanceof ModScoreV2);
        this.accuracy = clamp(score.accuracy, 0, 1);
        this.scoreMaxCombo = clamp(score.maxCombo, 0, osuAttributes.maxCombo);
        this.countGreat = score.statistics.get(HitResult.Great) ?? 0;
        this.countOk = score.statistics.get(HitResult.Ok) ?? 0;
        this.countMeh = score.statistics.get(HitResult.Meh) ?? 0;
        this.countMiss = score.statistics.get(HitResult.Miss) ?? 0;
        this.countSliderEndsDropped = osuAttributes.sliderCount - (score.statistics.get(HitResult.SliderTailHit) ?? 0);
        this.countSliderTickMiss = score.statistics.get(HitResult.LargeTickMiss) ?? 0;
        this.effectiveMissCount = this.countMiss;

        const difficulty = new BeatmapDifficulty().copyFrom(score.beatmapInfo.difficulty);

        for (const mod of mods.filter(m => isApplicableToDifficulty(m)))
            mod.applyToDifficulty(difficulty);

        this.clockRate = ModUtils.calculateRateWithMods(mods);

        const hitWindows = new OsuHitWindows();
        hitWindows.setDifficulty(difficulty.overallDifficulty);

        this.greatHitWindow = hitWindows.windowFor(HitResult.Great) / this.clockRate;
        this.okHitWindow = hitWindows.windowFor(HitResult.Ok) / this.clockRate;
        this.mehHitWindow = hitWindows.windowFor(HitResult.Meh) / this.clockRate;

        this.approachRate = this.calculateRateAdjustedApproachRate(difficulty.approachRate, this.clockRate);
        this.overallDifficulty = (79.5 - this.greatHitWindow) / 6;
        this.drainRate = difficulty.drainRate;

        const comboBasedEstimatedMissCount = this.calculateComboBasedEstimatedMissCount(osuAttributes);
        let scoreBasedEstimatedMissCount: number | undefined;

        if (
            this.usingClassicSliderAccuracy
            && !this.usingScoreV2
            && score.legacyTotalScore !== undefined
            && score.legacyTotalScore > 0
        ) {
            const legacyScoreMissCalculator = new OsuLegacyScoreMissCalculator(score, osuAttributes);
            scoreBasedEstimatedMissCount = legacyScoreMissCalculator.calculate();

            this.effectiveMissCount = scoreBasedEstimatedMissCount;
        } else
            this.effectiveMissCount = comboBasedEstimatedMissCount;

        this.effectiveMissCount = Math.max(this.countMiss, this.effectiveMissCount);
        this.effectiveMissCount = Math.min(this.totalHits, this.effectiveMissCount);
        this.effectiveMissCount = Math.max(0, this.effectiveMissCount);

        if (this.effectiveMissCount > 0) {
            this.aimEstimatedSliderBreaks = this.calculateEstimatedSliderBreaks(
                osuAttributes.aimTopWeightedSliderFactor, osuAttributes
            );
            this.speedEstimatedSliderBreaks = this.calculateEstimatedSliderBreaks(
                osuAttributes.speedTopWeightedSliderFactor, osuAttributes
            );
        }

        let multiplier = OsuPerformanceCalculator.performance_base_multiplier;
        if (mods.some(m => m instanceof OsuModNoFail))
            multiplier *= Math.max(0.90, 1 - 0.02 * this.effectiveMissCount);

        if (mods.some(m => m instanceof OsuModSpunOut) && this.totalHits > 0)
            multiplier *= 1 - pow(osuAttributes.spinnerCount / this.totalHits, 0.85);

        if (mods.some(m => m instanceof OsuModRelax)) {
            const okMultiplier = 0.75 * Math.max(
                0,
                this.overallDifficulty > 0 ? 1 - this.overallDifficulty / 13.33 : 1
            );
            const mehMultiplier = Math.max(
                0,
                this.overallDifficulty > 0 ? 1 - pow(this.overallDifficulty / 13.33, 5) : 1
            );

            this.effectiveMissCount = Math.min(
                this.effectiveMissCount + this.countOk * okMultiplier + this.countMeh * mehMultiplier,
                this.totalHits
            );
        }

        this.speedDeviation = this.calculateSpeedDeviation(osuAttributes);

        const aimValue = this.computeAimValue(mods, osuAttributes);
        const speedValue = this.computeSpeedValue(mods, osuAttributes);
        const accuracyValue = this.computeAccuracyValue(mods, osuAttributes);
        const readingValue = this.computeReadingValue(osuAttributes);
        const flashlightValue = this.computeFlashlightValue(mods, osuAttributes);
        const cognitionValue = OsuDifficultyCalculator.sumCognitionDifficulty(readingValue, flashlightValue);
        const totalValue = norm(
            OsuPerformanceCalculator.performance_norm_exponent,
            aimValue, speedValue, accuracyValue, cognitionValue
        ) * multiplier;

        return new OsuPerformanceAttributes(
            totalValue,
            aimValue,
            speedValue,
            accuracyValue,
            flashlightValue,
            readingValue,
            this.effectiveMissCount,
            this.speedDeviation,
            comboBasedEstimatedMissCount,
            scoreBasedEstimatedMissCount,
            this.aimEstimatedSliderBreaks,
            this.speedEstimatedSliderBreaks
        );
    }

    /**
     * Computes aim performance points, accounting for dropped sliders, beatmap length bonus,
     * effective miss and slider-break penalties, Blinds/Traceable bonuses, and score accuracy.
     * Returns `0` when {@link OsuModAutopilot} is active.
     */
    private computeAimValue(mods: Mod[], attributes: OsuDifficultyAttributes): number {
        if (mods.some(m => m instanceof OsuModAutopilot))
            return 0;

        let aimDifficulty = attributes.aimDifficulty;

        if (attributes.sliderCount > 0 && attributes.aimDifficultSliderCount > 0) {
            let estimatedImproperlyFollowedDifficultSliders = clamp(
                this.countSliderEndsDropped + this.countSliderTickMiss,
                0,
                attributes.aimDifficultSliderCount
            );

            if (this.usingClassicSliderAccuracy) {
                const maximumPossibleDroppedSliders = this.totalImperfectHits;
                estimatedImproperlyFollowedDifficultSliders = clamp(
                    Math.min(maximumPossibleDroppedSliders, attributes.maxCombo - this.scoreMaxCombo),
                    0,
                    attributes.aimDifficultSliderCount
                );
            }

            const sliderNerfFactor = (1 - attributes.sliderFactor) *
                pow(1 - estimatedImproperlyFollowedDifficultSliders / attributes.aimDifficultSliderCount, 3) +
                attributes.sliderFactor;

            aimDifficulty *= sliderNerfFactor;
        }

        let aimValue = OsuPerformanceCalculator.difficultyToPerformance(aimDifficulty);
        const lengthBonus = 0.95 + 0.35 * Math.min(1, this.totalHits / 2000) +
            (this.totalHits > 2000 ? Math.log10(this.totalHits / 2000) * 0.5 : 0);

        aimValue *= lengthBonus;

        if (this.effectiveMissCount > 0) {
            const relevantMissCount = Math.min(
                this.effectiveMissCount + this.aimEstimatedSliderBreaks,
                this.totalImperfectHits + this.countSliderTickMiss
            );

            aimValue *= this.calculateMissPenalty(relevantMissCount, attributes.aimDifficultStrainCount);
        }

        if (mods.some(m => m instanceof OsuModBlinds))
            aimValue *= 1.3 +
                (
                    this.totalHits * (0.0016 / (1 + 2 * this.effectiveMissCount)) * pow(this.accuracy, 16)
                ) * (1 - 0.003 * this.drainRate * this.drainRate);

        else if (mods.some(m => m instanceof OsuModTraceable))
            aimValue *= 1 + this.calculateTraceableBonus(attributes.sliderFactor);

        aimValue *= this.accuracy;
        return aimValue;
    }

    /**
     * Computes speed performance points from speed difficulty, miss penalties, Blinds bonus,
     * high-deviation attenuation, and an effective accuracy curve derived from {@link speedDeviation}.
     * Returns `0` when {@link OsuModRelax} is active or no valid speed deviation exists.
     */
    private computeSpeedValue(mods: Mod[], attributes: OsuDifficultyAttributes): number {
        if (mods.some(m => m instanceof OsuModRelax) || this.speedDeviation === undefined)
            return 0;

        const speedDifficulty = attributes.speedDifficulty * this.calculateSpeedHighDeviationNerf(attributes);
        let speedValue = OsuPerformanceCalculator.difficultyToPerformance(speedDifficulty);

        if (this.effectiveMissCount > 0) {
            const relevantMissCount = Math.min(
                this.effectiveMissCount + this.speedEstimatedSliderBreaks,
                this.totalImperfectHits + this.countSliderTickMiss
            );

            speedValue *= this.calculateMissPenalty(relevantMissCount, attributes.speedDifficultStrainCount);
        }

        if (mods.some(m => m instanceof OsuModBlinds))
            speedValue *= 1.12;

        const effectiveHitWindow = SQRT2 * 20 * pow(4 / speedDifficulty, 0.35);
        const effectiveAccuracy = probabilityNormal(effectiveHitWindow, this.speedDeviation);

        speedValue *= pow(effectiveAccuracy, 2);
        return speedValue;
    }

    /**
     * Computes accuracy performance points from hit-circle (and modern slider) judgement accuracy,
     * rate-adjusted overall difficulty, object count scaling, and Blinds/Traceable bonuses.
     * Returns `0` when {@link OsuModRelax} is active.
     */
    private computeAccuracyValue(mods: Mod[], attributes: OsuDifficultyAttributes): number {
        if (mods.some(m => m instanceof OsuModRelax))
            return 0;

        let betterAccuracyPercentage: number;
        let amountHitObjectsWithAccuracy = attributes.hitCircleCount;

        if (!this.usingClassicSliderAccuracy || this.usingScoreV2)
            amountHitObjectsWithAccuracy += attributes.sliderCount;

        if (amountHitObjectsWithAccuracy > 0)
            betterAccuracyPercentage = (
                (this.countGreat - Math.max(this.totalHits - amountHitObjectsWithAccuracy, 0)) *
                6 + this.countOk * 2 + this.countMeh
            ) / (amountHitObjectsWithAccuracy * 6);
        else
            betterAccuracyPercentage = 0;

        if (betterAccuracyPercentage < 0)
            betterAccuracyPercentage = 0;

        let accuracyValue = pow(1.52163, this.overallDifficulty) *
            pow(betterAccuracyPercentage, 24) *
            2.83;

        accuracyValue *= amountHitObjectsWithAccuracy < 1000
            ? pow(amountHitObjectsWithAccuracy / 1000, 0.3)
            : pow(amountHitObjectsWithAccuracy / 1000, 0.1);

        if (mods.some(m => m instanceof OsuModBlinds))
            accuracyValue *= 1.14;

        else if (mods.some(m => m instanceof OsuModTraceable))
            accuracyValue *= 1 + 0.08 * reverseLerp(this.approachRate, 11.5, 10);

        return accuracyValue;
    }

    /** Computes reading performance points from reading difficulty, effective miss and aim slider-break penalties, and cubed score accuracy. */
    private computeReadingValue(attributes: OsuDifficultyAttributes): number {
        let readingValue = OsuPerformanceCalculator.difficultyToPerformance(attributes.readingDifficulty);

        if (this.effectiveMissCount > 0)
            readingValue *= this.calculateMissPenalty(
                this.effectiveMissCount + this.aimEstimatedSliderBreaks,
                attributes.readingDifficultNoteCount
            );

        readingValue *= pow(this.accuracy, 3);
        return readingValue;
    }

    /**
     * Computes Flashlight performance points scaled by miss count, combo scaling factor, and accuracy.
     * Returns `0` when {@link OsuModFlashlight} is not active.
     *
     * @throws Error If {@link OsuModFlashlight} is active but `attributes.flashlightDifficulty` is `undefined`.
     */
    private computeFlashlightValue(mods: Mod[], attributes: OsuDifficultyAttributes): number {
        if (!mods.some(m => m instanceof OsuModFlashlight))
            return 0;

        if (attributes.flashlightDifficulty === undefined)
            throw new Error("flashlightDifficulty is required when Flashlight mod is active.");

        let flashlightValue = Flashlight.difficultyToPerformance(attributes.flashlightDifficulty);

        if (this.effectiveMissCount > 0)
            flashlightValue *= 0.97 *
                pow(
                    1 - pow(this.effectiveMissCount / this.totalHits, 0.775),
                    pow(this.effectiveMissCount, 0.875)
                );

        flashlightValue *= this.getComboScalingFactor(attributes);
        flashlightValue *= 0.5 + this.accuracy / 2;

        return flashlightValue;
    }

    /** Converts an approach rate to its effective AR at `clockRate` by scaling approach preempt time and inverting the AR range. */
    private calculateRateAdjustedApproachRate(approachRate: number, clockRate: number): number {
        const preempt = BeatmapDifficulty.difficultyRange(
            approachRate, OsuHitObject.preempt_max, OsuHitObject.preempt_mid, OsuHitObject.preempt_min
        ) / clockRate;

        return BeatmapDifficulty.inverseDifficultyRange(
            preempt, OsuHitObject.preempt_max, OsuHitObject.preempt_mid, OsuHitObject.preempt_min
        );
    }

    /**
     * Estimates total misses (including unobserved slider breaks) from the score's max combo relative to
     * an expected full-combo threshold, bounded by imperfect hits or tick misses and maximum possible slider breaks.
     */
    private calculateComboBasedEstimatedMissCount(attributes: OsuDifficultyAttributes): number {
        if (attributes.sliderCount <= 0)
            return this.countMiss;

        let missCount = this.countMiss;

        if (this.usingClassicSliderAccuracy) {
            const likelyMissedSliderendPortion = 0.04 + 0.06 *
                pow(Math.min(attributes.aimTopWeightedSliderFactor, 1), 2);

            const fullComboThreshold = attributes.maxCombo -
                Math.min(4 + likelyMissedSliderendPortion * attributes.sliderCount, attributes.sliderCount);

            if (this.scoreMaxCombo < fullComboThreshold)
                missCount = fullComboThreshold / Math.max(1, this.scoreMaxCombo);

            missCount = Math.min(missCount, this.totalImperfectHits);

            const maxPossibleSliderBreaks = Math.min(
                attributes.sliderCount, toInt((attributes.maxCombo - this.scoreMaxCombo) / 2)
            );
            const sliderBreaks = missCount - this.countMiss;

            if (sliderBreaks > maxPossibleSliderBreaks)
                missCount = this.countMiss + maxPossibleSliderBreaks;
        } else {
            const fullComboThreshold = attributes.maxCombo - this.countSliderEndsDropped;

            if (this.scoreMaxCombo < fullComboThreshold)
                missCount = fullComboThreshold / Math.max(1, this.scoreMaxCombo);

            missCount = Math.min(missCount, this.countSliderTickMiss + this.countMiss);
        }

        return missCount;
    }

    /**
     * Estimates how many non-miss mistakes (`Ok` + `Meh`) correspond to slider breaks on classic-accuracy scores,
     * weighted by the skill's top-weighted slider factor and missed combo ratio.
     */
    private calculateEstimatedSliderBreaks(
        topWeightedSliderFactor: number, attributes: OsuDifficultyAttributes
    ): number {
        const nonMissMistake = this.countOk + this.countMeh;

        if (!this.usingClassicSliderAccuracy || nonMissMistake === 0)
            return 0;

        const missedComboPercent = 1 - this.scoreMaxCombo / attributes.maxCombo;

        let estimatedSliderBreaks = Math.min(nonMissMistake, this.effectiveMissCount * topWeightedSliderFactor);
        const nonMissMistakeAdjustment = (nonMissMistake - estimatedSliderBreaks + 4.5) / (nonMissMistake + 4);

        estimatedSliderBreaks *= smoothstep(this.effectiveMissCount, 1, 2);
        return estimatedSliderBreaks *
            nonMissMistakeAdjustment *
            logistic(missedComboPercent, 0.33, 15);
    }

    /**
     * Estimates tapping timing standard deviation in milliseconds across speed-relevant notes using a
     * Wilson lower bound on `Great` hit probability, a truncated normal approximation within the `Ok` window,
     * and uniform variance across the `Meh` window. Returns `undefined` when no relevant hits were landed.
     */
    private calculateSpeedDeviation(attributes: OsuDifficultyAttributes): number | undefined {
        if (this.totalSuccessfulHits === 0)
            return undefined;

        let speedNoteCount = attributes.speedNoteCount;
        speedNoteCount += (this.totalHits - attributes.speedNoteCount) * 0.1;

        const relevantCountMiss = Math.min(this.countMiss, speedNoteCount);
        const relevantCountMeh = Math.min(this.countMeh, speedNoteCount - relevantCountMiss);
        const relevantCountOk = Math.min(this.countOk, speedNoteCount - relevantCountMiss - relevantCountMeh);
        const relevantCountGreat = Math.max(
            0, speedNoteCount - relevantCountMiss - relevantCountMeh - relevantCountOk
        );

        if (relevantCountGreat + relevantCountOk + relevantCountMeh <= 0)
            return undefined;

        const z = 2.32634787404;

        const n = Math.max(1, relevantCountGreat + relevantCountOk);
        const p = relevantCountGreat / n;
        const pLowerBound = Math.min(
            p,
            (n * p + z * z / 2) / (n + z * z) - z / (n + z * z) * Math.sqrt(n * p * (1 - p) + z * z / 4)
        );

        let deviation = this.okHitWindow / Math.sqrt(3);
        if (pLowerBound > 0.01) {
            deviation = this.greatHitWindow / (SQRT2 * erfInv(pLowerBound));
            const okHitWindowTailAmount = Math.sqrt(2 / Math.PI)
                * this.okHitWindow * Math.exp(-0.5 * pow(this.okHitWindow / deviation, 2))
                / (deviation * probabilityNormal(this.okHitWindow, deviation));

            deviation *= Math.sqrt(1 - okHitWindowTailAmount);
        }

        const mehVariance = (
            this.mehHitWindow * this.mehHitWindow + this.okHitWindow *
            this.mehHitWindow + this.okHitWindow * this.okHitWindow
        ) / 3;

        return Math.sqrt(
            ((relevantCountGreat + relevantCountOk) * pow(deviation, 2) + relevantCountMeh * mehVariance)
            / (relevantCountGreat + relevantCountOk + relevantCountMeh)
        );
    }

    /** Computes a smooth miss penalty factor that scales inversely with `missCount` relative to `log(difficultStrainCount)`. */
    private calculateMissPenalty(missCount: number, difficultStrainCount: number): number {
        return 0.93 / (missCount / (4 * Math.log(Math.max(1, difficultStrainCount))) + 1);
    }

    /** Computes the additive aim bonus for {@link OsuModTraceable} based on rate-adjusted approach rate and slider visibility. */
    private calculateTraceableBonus(sliderFactor: number = 1): number {
        const highApproachRateSliderVisibilityFactor = 0.5 + pow(sliderFactor, 6) / 2;
        const lowApproachRateSliderVisibilityFactor = pow(sliderFactor, 6);

        let traceableBonus = 0.0275;
        traceableBonus += 0.025 * (12 - Math.max(this.approachRate, 7)) * highApproachRateSliderVisibilityFactor;

        if (this.approachRate < 7)
            traceableBonus += 0.025 * (7 - Math.max(this.approachRate, 0)) * lowApproachRateSliderVisibilityFactor;

        if (this.approachRate < 0)
            traceableBonus += 0.025 * (1 - pow(1.5, this.approachRate)) * lowApproachRateSliderVisibilityFactor;

        return traceableBonus;
    }

    /** Attenuates excess speed pp logarithmically when {@link speedDeviation} is high relative to the beatmap's speed difficulty. */
    private calculateSpeedHighDeviationNerf(attributes: OsuDifficultyAttributes): number {
        if (this.speedDeviation === undefined)
            return 0;

        const excessSpeedDifficultyCutoff = 2.9 + 1.45 * pow(22 / this.speedDeviation, 5);

        if (attributes.speedDifficulty <= excessSpeedDifficultyCutoff)
            return 1;

        const scale = 0.45;

        let adjustedSpeedDifficulty = scale * (
            Math.log((attributes.speedDifficulty - excessSpeedDifficultyCutoff) / scale + 1) + excessSpeedDifficultyCutoff / scale
        );
        const amount = 1 - reverseLerp(this.speedDeviation, 22, 27);
        adjustedSpeedDifficulty = lerp(adjustedSpeedDifficulty, attributes.speedDifficulty, amount);

        return adjustedSpeedDifficulty / attributes.speedDifficulty;
    }

    /** Computes the sub-linear `(scoreMaxCombo / maxCombo)^0.8` scaling factor used by Flashlight performance. */
    private getComboScalingFactor(attributes: OsuDifficultyAttributes): number {
        return attributes.maxCombo <= 0
            ? 1
            : Math.min(pow(this.scoreMaxCombo, 0.8) / pow(attributes.maxCombo, 0.8), 1);
    }
}