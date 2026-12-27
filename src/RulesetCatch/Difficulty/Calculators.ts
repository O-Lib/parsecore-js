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
import {ModFlashlight} from "../../Ruleset/Mods/ModFlashlight";
import {ModHidden} from "../../Ruleset/Mods/ModHidden";
import {ModNoFail} from "../../Ruleset/Mods/ModNoFail";
import {HitResult} from "../../Ruleset/Score/HitResult";
import type {ScoreInfo} from "../../Ruleset/Score/ScoreInfo";
import type {WorkingBeatmap} from "../../Ruleset/WorkingBeatmap";
import {toF32} from "../../Utils/ConvertNumber";
import {pow} from "../../Utils/DiffUtils";
import {clamp} from "../../Utils/MathUtils";
import {ModUtils} from "../../Utils/ModUtils";
import {CatchBeatmap} from "../Beatmaps";
import {Catch} from "../Catch";
import {Banana} from "../Objects/BananaShower";
import type {CatchHitObject} from "../Objects/CatchHitObject";
import {TinyDroplet} from "../Objects/Droplet";
import {CatchDifficultyAttributes, CatchPerformanceAttributes} from "./CatchAttributes";
import {CatchDifficultyHitObject} from "./Preprocessing/CatchDifficultyHitObject.ts";
import type {Flow} from "./Preprocessing/Flow.ts";
import {Movement} from "./Skills/Movement";

/** Computes osu!catch star rating and difficulty attributes using the {@link Movement} strain skill. */
export class CatchDifficultyCalculator extends DifficultyCalculator {
    private readonly difficulty_multiplier = 5.94;

    /**
     * Initializes an osu!catch difficulty calculator for a working beatmap (ruleset ID `2`).
     *
     * @param workingBeatmap - Source working beatmap to evaluate.
     */
    constructor(workingBeatmap: WorkingBeatmap) {
        super(workingBeatmap, 2);
    }

    /**
     * Builds {@link CatchDifficultyAttributes} by scaling the square root of the {@link Movement}
     * skill's difficulty value by `4.59` (returning `0` star rating for empty beatmaps).
     */
    protected override createDifficultyAttributes(
        beatmap: Beatmap, mods: Mod[], skills: Skill[]
    ): DifficultyAttributes {
        if (beatmap.hitObjects.length === 0)
            return new CatchDifficultyAttributes(mods);

        return new CatchDifficultyAttributes(
            mods,
            Math.sqrt(skills.find(s => s instanceof Movement)!.difficultyValue) * this.difficulty_multiplier,
            beatmap.maxCombo
        );
    }

    /**
     * Builds {@link CatchDifficultyHitObject} entries for all palpable fruits and regular droplets
     * (excluding {@link Banana} and {@link TinyDroplet} objects), applying osu!catch's `float32`
     * high-CS (`CS > 5.5`) half-catcher width shrinkage.
     */
    protected createDifficultyHitObjects(beatmap: Beatmap, mods: Mod[]): DifficultyHitObject[] {
        const objects: DifficultyHitObject[] = [];
        const flows: Flow[] = [];

        const clockRate = ModUtils.calculateRateWithMods(mods);
        const difficulty = beatmap.difficulty;
        let lastObject: CatchHitObject | undefined;

        let halfCatcherWidth = toF32(
            Catch.calculateCatchWidth(difficulty) * toF32(0.5)
        );
        halfCatcherWidth = toF32(
            halfCatcherWidth * toF32(
                1 - toF32(
                    Math.max(
                        0,
                        toF32(difficulty.circleSize - 6)
                    ) * toF32(0.0625)
                )
            )
        );

        for (const hitObject of CatchBeatmap.getPalpableObjects(beatmap.hitObjects)) {
            if (hitObject instanceof Banana || hitObject instanceof TinyDroplet)
                continue;

            if (lastObject !== undefined)
                objects.push(new CatchDifficultyHitObject(
                    hitObject,
                    lastObject,
                    clockRate,
                    objects,
                    objects.length,
                    halfCatcherWidth,
                    flows
                ));

            lastObject = hitObject;
        }

        return objects;
    }

    /** Creates the single {@link Movement} skill evaluated for osu!catch difficulty. */
    protected override createSkills(beatmap: Beatmap, mods: Mod[]): Skill[] {
        return [
            new Movement(mods, beatmap.difficulty.circleSize)
        ];
    }
}

/** Computes osu!catch performance points (pp) from score statistics, combo, accuracy, effective approach rate, and active mods. */
export class CatchPerformanceCalculator extends PerformanceCalculator {
    private readonly performance_multiplier = 1.01;

    private count300: number = 0;
    private count100: number = 0;
    private count50: number = 0;
    private countKatu: number = 0;
    private countMiss: number = 0;

    private get totalHits(): number {
        return this.count300 + this.count100 + this.count50 + this.countKatu + this.countMiss;
    }

    private get totalSuccessfulHits(): number {
        return this.count300 + this.count100 + this.count50;
    }

    private get totalComboHits(): number {
        return this.count300 + this.count100 + this.countMiss;
    }

    private get accuracy(): number {
        return this.totalHits === 0 ? 0 : clamp(this.totalSuccessfulHits / this.totalHits, 0, 1);
    }

    /**
     * Computes osu!catch performance points from star rating, hit-count length bonus, miss penalty
     * (counting both fruit and large droplet misses), combo scaling, clock-rate-adjusted approach rate
     * bonus, Hidden/Flashlight/No Fail mod adjustments, and `accuracy^5.5` scaling.
     */
    protected override createPerformanceAttributes(
        score: ScoreInfo, attributes: DifficultyAttributes
    ): PerformanceAttributes {
        const catchAttributes = attributes as CatchDifficultyAttributes;

        this.count300 = score.statistics.get(HitResult.Great) ?? 0;
        this.count100 = score.statistics.get(HitResult.LargeTickHit) ?? 0;
        this.count50 = score.statistics.get(HitResult.SmallTickHit) ?? 0;
        this.countKatu = score.statistics.get(HitResult.SmallTickMiss) ?? 0;

        const misses = score.statistics.get(HitResult.Miss) ?? 0;
        const largeTickMisses = score.statistics.get(HitResult.LargeTickMiss) ?? 0;
        this.countMiss = Math.max(misses + largeTickMisses, 0);

        const scoreMaxCombo = clamp(score.maxCombo, 0, catchAttributes.maxCombo);

        let value = pow(5 * Math.max(1, catchAttributes.starRating / 0.0049) - 4, 2.1) / 210000;
        value *= pow(0.97, this.countMiss);

        if (catchAttributes.maxCombo > 0)
            value *= Math.min(pow(scoreMaxCombo, 0.35) / pow(catchAttributes.maxCombo, 0.35), 1);

        const difficulty = new BeatmapDifficulty().copyFrom(score.beatmapInfo.difficulty);

        for (const mod of score.mods.filter(m => isApplicableToDifficulty(m)))
            mod.applyToDifficulty(difficulty);

        const clockRate = ModUtils.calculateRateWithMods(score.mods);
        const preempt = BeatmapDifficulty.difficultyRange(
            difficulty.approachRate, 1800, 1200, 450
        ) / clockRate;

        const approachRate = preempt > 1200 ? -(preempt - 1800) / 120 : -(preempt - 1200) / 150 + 5;

        let approachRateFactor = 1;
        if (approachRate > 9)
            approachRateFactor += 0.1 * (approachRate - 9);

        if (approachRate > 10)
            approachRateFactor += 0.1 * (approachRate - 10);
        else if (approachRate < 8)
            approachRateFactor += 0.025 * (8 - approachRate);

        value *= approachRateFactor;

        if (score.mods.some(m => m instanceof ModHidden)) {
            if (approachRate <= 10)
                value *= 1.05 + 0.075 * (10 - approachRate);
            else if (approachRate > 10)
                value *= 1.01 + 0.04 * (11 - Math.min(11, approachRate));
        }

        if (score.mods.some(m => m instanceof ModFlashlight)) {
            const totalCombo = this.totalComboHits;
            const flashlightLengthBonus = 1.35 * (
                0.95 + 0.3 * Math.min(1, totalCombo / 2500) +
                (totalCombo > 2500 ? Math.log10(totalCombo / 2500) * 0.475 : 0)
            );

            value *= flashlightLengthBonus;
        }

        value *= pow(this.accuracy, 5.5);

        if (score.mods.some(m => m instanceof ModNoFail))
            value *= Math.max(0.9, 1 - 0.02 * this.countMiss);

        value *= this.performance_multiplier;
        return new CatchPerformanceAttributes(value);
    }
}