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
import {IntervalGroupingUtils} from "../../../Utils/TaikoUtils";
import type {Hit} from "../../Objects/Hit";
import {AlternatingMonoPattern, MonoStreak, RepeatingHitPatterns} from "./Colour/Data";
import {SamePatternsGroupedHitObjects, SameRhythmHitObjectGrouping} from "./Rhythm/Data";
import type {TaikoDifficultyHitObject} from "./TaikoDifficultyHitObject";

/**
 * Static preprocessor that encodes osu!taiko difficulty hit objects into hierarchical color structures
 * ({@link MonoStreak}, {@link AlternatingMonoPattern}, {@link RepeatingHitPatterns}) and assigns them to each object's `colourData`.
 */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class TaikoColourDifficultyPreprocessor {
    /**
     * Encodes `hitObjects` into repeating color patterns, links parent references and sibling indices,
     * and populates `colourData` on every hit object.
     *
     * @param hitObjects - Ordered taiko difficulty hit objects to preprocess.
     */
    public static processAndAssign(hitObjects: DifficultyHitObject[]): void {
        const hitPatterns = TaikoColourDifficultyPreprocessor.encode(hitObjects);

        for (const repeatingHitPattern of hitPatterns) {
            for (let i = 0; i < repeatingHitPattern.alternatingMonoPatterns.length; ++i) {
                const monoPattern = repeatingHitPattern.alternatingMonoPatterns[i];
                monoPattern.parent = repeatingHitPattern;
                monoPattern.index = i;

                for (let j = 0; j < monoPattern.monoStreaks.length; ++j) {
                    const monoStreak = monoPattern.monoStreaks[j];
                    monoStreak.parent = monoPattern;
                    monoStreak.index = j;

                    for (const hitObject of monoStreak.hitObjects) {
                        hitObject.colourData.repeatingHitPattern = repeatingHitPattern;
                        hitObject.colourData.alternatingMonoPattern = monoPattern;
                        hitObject.colourData.monoStreak = monoStreak;
                    }
                }
            }
        }
    }

    /** Runs the three-stage color encoding pipeline: mono streaks, alternating mono patterns, and repeating hit patterns. */
    private static encode(data: DifficultyHitObject[]): RepeatingHitPatterns[] {
        const monoStreaks = TaikoColourDifficultyPreprocessor.encodeMonoStreak(data);
        const alternatingMonoPatterns = TaikoColourDifficultyPreprocessor.encodeAlternatingMonoPattern(monoStreaks);

        return TaikoColourDifficultyPreprocessor.encodeRepeatingHitPattern(
            alternatingMonoPatterns
        );
    }

    /**
     * Groups consecutive hit objects sharing the same {@link Hit.type} (compared against `previousNote(0)`)
     * into {@link MonoStreak} runs and caches each object's `monoStreakIndex`.
     */
    private static encodeMonoStreak(data: DifficultyHitObject[]): MonoStreak[] {
        const monoStreaks: MonoStreak[] = [];

        let currentMonoStreak: MonoStreak | undefined;
        for (let i = 0; i < data.length; i++) {
            const taikoObject = data[i] as TaikoDifficultyHitObject;
            const previousObject = taikoObject.previousNote(0);

            if (currentMonoStreak === undefined
                || previousObject === undefined
                || (taikoObject.baseObject as Hit)?.type !== (previousObject.baseObject as Hit).type
            ) {
                currentMonoStreak = new MonoStreak();
                monoStreaks.push(currentMonoStreak);
            }

            taikoObject.colourData.monoStreakIndex = currentMonoStreak.hitObjects.length;
            currentMonoStreak.hitObjects.push(taikoObject);
        }

        return monoStreaks;
    }

    /** Groups adjacent {@link MonoStreak} runs with identical {@link MonoStreak.runLength} into {@link AlternatingMonoPattern} entries. */
    private static encodeAlternatingMonoPattern(data: MonoStreak[]): AlternatingMonoPattern[] {
        const monoPatterns: AlternatingMonoPattern[] = [];

        let currentMonoPattern: AlternatingMonoPattern | undefined;
        for (let i = 0; i < data.length; i++) {
            if (currentMonoPattern === undefined || data[i].runLength !== data[i - 1].runLength) {
                currentMonoPattern = new AlternatingMonoPattern();
                monoPatterns.push(currentMonoPattern);
            }

            currentMonoPattern.monoStreaks.push(data[i]);
        }

        return monoPatterns;
    }

    /**
     * Groups {@link AlternatingMonoPattern} entries into linked {@link RepeatingHitPatterns} nodes—coupling
     * consecutive entries whenever `data[i]` repeats `data[i + 2]`—and computes each node's repetition interval.
     */
    private static encodeRepeatingHitPattern(data: AlternatingMonoPattern[]): RepeatingHitPatterns[] {
        const hitPatterns: RepeatingHitPatterns[] = [];

        let currentHitPattern: RepeatingHitPatterns | undefined;
        for (let i = 0; i < data.length; i++) {
            currentHitPattern = new RepeatingHitPatterns(currentHitPattern);

            let isCoupled = i < data.length - 2 && data[i].isRepetitionOf(data[i + 2]);
            if (!isCoupled)
                currentHitPattern.alternatingMonoPatterns.push(data[i]);
            else {
                while (isCoupled) {
                    currentHitPattern.alternatingMonoPatterns.push(data[i]);
                    i++;
                    isCoupled = i < data.length - 2 && data[i].isRepetitionOf(data[i + 2]);
                }

                currentHitPattern.alternatingMonoPatterns.push(data[i]);
                currentHitPattern.alternatingMonoPatterns.push(data[i + 1]);
                i++;
            }

            hitPatterns.push(currentHitPattern);
        }

        for (let i = 0; i < hitPatterns.length; i++)
            hitPatterns[i].findRepetitionInterval();

        return hitPatterns;
    }
}

/**
 * Static preprocessor that partitions osu!taiko note objects into rhythm and pattern groupings
 * based on consistent timing intervals and assigns them to each object's `rhythmData`.
 */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class TaikoRhythmDifficultyPreprocessor {
    /**
     * Builds {@link SameRhythmHitObjectGrouping} and {@link SamePatternsGroupedHitObjects} sequences from `hitObjects`
     * and assigns them to each note's `rhythmData`.
     *
     * @param hitObjects - Ordered note-only taiko difficulty hit objects to preprocess.
     */
    public static processAndAssign(hitObjects: TaikoDifficultyHitObject[]): void {
        const rhythmGroups = TaikoRhythmDifficultyPreprocessor.createRhythmGrouped(
            hitObjects
        );
        for (const rhythmGroup of rhythmGroups) {
            for (const hitObject of rhythmGroup.hitObjects)
                hitObject.rhythmData.sameRhythmGroupedHitObjects = rhythmGroup;
        }

        const patternGroups = TaikoRhythmDifficultyPreprocessor.createPatternGrouped(
            rhythmGroups
        );
        for (const patternGroup of patternGroups) {
            for (const hitObject of patternGroup.allHitObjects)
                hitObject.rhythmData.samePatternsGroupedHitObjects = patternGroup;
        }
    }

    /** Partitions `hitObjects` by consistent note intervals via {@link IntervalGroupingUtils.groupByInterval} into linked rhythm groups. */
    private static createRhythmGrouped(
        hitObjects: TaikoDifficultyHitObject[]
    ): SameRhythmHitObjectGrouping[] {
        const rhythmGroups: SameRhythmHitObjectGrouping[] = [];

        for (const grouped of IntervalGroupingUtils.groupByInterval(hitObjects))
            rhythmGroups.push(new SameRhythmHitObjectGrouping(grouped, rhythmGroups.at(-1)));

        return rhythmGroups;
    }

    /** Partitions `rhythmGroups` by consistent group-to-group intervals via {@link IntervalGroupingUtils.groupByInterval} into linked pattern groups. */
    private static createPatternGrouped(
        rhythmGroups: SameRhythmHitObjectGrouping[]
    ): SamePatternsGroupedHitObjects[] {
        const patternGroups: SamePatternsGroupedHitObjects[] = [];

        for (const grouped of IntervalGroupingUtils.groupByInterval(rhythmGroups))
            patternGroups.push(new SamePatternsGroupedHitObjects(grouped, patternGroups.at(-1)));

        return patternGroups;
    }
}