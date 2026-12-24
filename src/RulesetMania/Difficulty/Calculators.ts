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

import type {Beatmap} from "../../Parse/Beatmap";
import type {DifficultyAttributes, PerformanceAttributes} from "../../Ruleset/Difficulty/Attributes";
import {DifficultyCalculator, PerformanceCalculator} from "../../Ruleset/Difficulty/Calculators";
import type {DifficultyHitObject} from "../../Ruleset/Difficulty/DifficultyHitObject";
import type {Skill} from "../../Ruleset/Difficulty/Skills/Skill";
import type {Mod} from "../../Ruleset/Mods/Mod";
import {ModEasy} from "../../Ruleset/Mods/ModEasy";
import {ModNoFail} from "../../Ruleset/Mods/ModNoFail";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import {HitResult} from "../../Ruleset/Score/HitResult";
import type {ScoreInfo} from "../../Ruleset/Score/ScoreInfo";
import type {WorkingBeatmap} from "../../Ruleset/WorkingBeatmap";
import {sum} from "../../Utils/Array";
import {toInt} from "../../Utils/ConvertNumber";
import {clamp, LegacySortHelper, roundHalfEven} from "../../Utils/MathUtils";
import {ModUtils} from "../../Utils/ModUtils";
import type {ManiaBeatmap} from "../Beatmaps";
import {HoldNote} from "../Objects/HoldNote";
import {ManiaDifficultyAttributes, ManiaPerformanceAttributes} from "./ManiaAttributes";
import {ManiaDifficultyHitObject} from "./ManiaDifficultyHitObject";
import {Strain} from "./Skills/Strain";

/** Evaluates osu!mania star rating and maximum combo using the per-column and overall {@link Strain} skill. */
export class ManiaDifficultyCalculator extends DifficultyCalculator {
    private readonly difficulty_multiplier = 0.018;

    /**
     * Initializes an osu!mania difficulty calculator for the given working beatmap.
     *
     * @param beatmap - Source working beatmap to convert and evaluate under ruleset ID `3`.
     */
    constructor(beatmap: WorkingBeatmap) {
        super(beatmap, 3);
    }

    /**
     * Builds {@link ManiaDifficultyAttributes} by scaling {@link Strain.difficultyValue} by `0.018`
     * and summing each object's maximum combo contribution.
     */
    protected override createDifficultyAttributes(
        beatmap: Beatmap, mods: Mod[], skills: Skill[]
    ): DifficultyAttributes {
        if (beatmap.hitObjects.length === 0)
            return new ManiaDifficultyAttributes(mods);

        return new ManiaDifficultyAttributes(
            mods,
            skills.find(s => s instanceof Strain)!.difficultyValue * this.difficulty_multiplier,
            sum(beatmap.hitObjects, h => this.maxComboForObject(h))
        );
    }

    /**
     * Sorts hit objects with {@link LegacySortHelper.sort} on rounded integer start times,
     * wraps objects starting from index `1` as {@link ManiaDifficultyHitObject} instances,
     * and indexes them into per-column lists.
     */
    protected override createDifficultyHitObjects(beatmap: Beatmap, mods: Mod[]): DifficultyHitObject[] {
        const sortedObjects = [...beatmap.hitObjects];
        const totalColumns = (beatmap as ManiaBeatmap).totalColumns;
        const clockRate = ModUtils.calculateRateWithMods(mods);

        LegacySortHelper.sort(
            sortedObjects,
            (a, b) => toInt(roundHalfEven(a.startTime)) - toInt(roundHalfEven(b.startTime))
        );

        const objects: DifficultyHitObject[] = [];
        const perColumnObjects: DifficultyHitObject[][] = new Array<DifficultyHitObject[]>(totalColumns);

        for (let column = 0; column < totalColumns; column++)
            perColumnObjects[column] = [] as DifficultyHitObject[];

        for (let i = 1; i < sortedObjects.length; i++) {
            const current = new ManiaDifficultyHitObject(
                sortedObjects[i], sortedObjects[i - 1], clockRate, objects, objects.length, perColumnObjects
            );

            objects.push(current);
            perColumnObjects[current.column].push(current);
        }

        return objects;
    }

    /** Creates the single {@link Strain} skill sized to the beatmap's {@link ManiaBeatmap.totalColumns}. */
    protected override createSkills(beatmap: Beatmap, mods: Mod[]): Skill[] {
        return [new Strain(mods, (beatmap as ManiaBeatmap).totalColumns)];
    }

    /** Preserves the legacy-sorted object order produced by {@link createDifficultyHitObjects} without re-sorting. */
    protected override sortObjects(objects: DifficultyHitObject[]): DifficultyHitObject[] {
        return objects;
    }

    /** Computes a hit object's maximum combo contribution: `1` for notes, or `1 + toInt(duration / 100)` for hold notes. */
    private maxComboForObject(hitObject: HitObject): number {
        if (hitObject instanceof HoldNote)
            return 1 + toInt((hitObject.endTime - hitObject.startTime) / 100);

        return 1;
    }
}

/** Computes osu!mania performance points (pp) from score judgement statistics, active mods, and {@link ManiaDifficultyAttributes}. */
export class ManiaPerformanceCalculator extends PerformanceCalculator {
    private countPerfect: number = 0;
    private countGreat: number = 0;
    private countGood: number = 0;
    private countOk: number = 0;
    private countMeh: number = 0;
    private countMiss: number = 0;
    private scoreAccuracy: number = 0;

    /**
     * Calculates mania performance attributes from custom accuracy and star rating,
     * applying `0.75x` for No Fail and `0.5x` for Easy.
     */
    protected override createPerformanceAttributes(score: ScoreInfo, attributes: DifficultyAttributes): PerformanceAttributes {
        const maniaAttributes = attributes as ManiaDifficultyAttributes;

        this.countPerfect = score.statistics.get(HitResult.Perfect) ?? 0;
        this.countGreat = score.statistics.get(HitResult.Great) ?? 0;
        this.countGood = score.statistics.get(HitResult.Good) ?? 0;
        this.countOk = score.statistics.get(HitResult.Ok) ?? 0;
        this.countMeh = score.statistics.get(HitResult.Meh) ?? 0;
        this.countMiss = Math.max(0, score.statistics.get(HitResult.Miss) ?? 0);
        this.scoreAccuracy = clamp(this.calculateCustomAccuracy(), 0, 1);

        let multiplier = 1;

        if (score.mods.some(m => m instanceof ModNoFail))
            multiplier *= 0.75;

        if (score.mods.some(m => m instanceof ModEasy))
            multiplier *= 0.5;

        const difficultyValue = this.computeDifficultyValue(maniaAttributes);
        const pp = difficultyValue * multiplier;

        return new ManiaPerformanceAttributes(
            pp, difficultyValue
        );
    }

    private get totalHits(): number {
        return this.countPerfect + this.countGreat + this.countGood + this.countOk + this.countMeh + this.countMiss;
    }

    /**
     * Evaluates the base difficulty pp value from star rating, custom accuracy (zero below 80%),
     * and an object-count length bonus saturating at 1,500 hits.
     */
    private computeDifficultyValue(attributes: ManiaDifficultyAttributes): number {
        return 8 *
            Math.max(attributes.starRating - 0.15, 0.05) ** 2.2 *
            Math.max(0, 5 * this.scoreAccuracy - 4) *
            (1 + 0.1 * Math.min(1, this.totalHits / 1500));
    }

    /** Computes mania pp accuracy weighting Perfect (`320`), Great (`300`), Good (`200`), Ok (`100`), and Meh (`50`) against `totalHits * 320`. */
    private calculateCustomAccuracy(): number {
        if (this.totalHits === 0)
            return 0;

        return (
            this.countPerfect * 320 +
            this.countGreat * 300 +
            this.countGood * 200 +
            this.countOk * 100 +
            this.countMeh * 50
        ) / (this.totalHits * 320);
    }
}