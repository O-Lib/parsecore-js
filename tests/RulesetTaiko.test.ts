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

import {describe, expect, it} from "vitest";
import type {Beatmap, DifficultyAttributes, PerformanceAttributes, 
    TaikoDifficultyAttributes,
    TaikoPerformanceAttributes} from "../src";
import {
    BeatmapDecoder, BeatmapDifficulty, HitResult,
    type Mod,
    ScoreInfo,
    TaikoDifficultyCalculator,
    TaikoModDoubleTime,
    TaikoModEasy,
    TaikoModHardRock,
    TaikoPerformanceCalculator,
    WorkingBeatmap 
} from "../src";
import {HitType} from "../src/Enums/HitType";
import type {HasInterval} from "../src/Interfaces/HitObjects/HasInterval";
import {FileHitSampleInfo, HitSampleInfo} from "../src/Parse/Audio";
import {ControlPointInfo} from "../src/Parse/Sections/ControlPointInfo";
import {TimingControlPoint} from "../src/Parse/Sections/ControlPoints/TimingControlPoint";
import type {Skill} from "../src/Ruleset/Difficulty/Skills/Skill";
import {HitObject} from "../src/Ruleset/Objects/HitObject";
import {ColourEvaluator} from "../src/RulesetTaiko/Difficulty/Evaluators/ColourEvaluator";
import {ReadingEvaluator} from "../src/RulesetTaiko/Difficulty/Evaluators/ReadingEvaluator";
import {RhythmEvaluator} from "../src/RulesetTaiko/Difficulty/Evaluators/RhythmEvaluator";
import {StaminaEvaluator} from "../src/RulesetTaiko/Difficulty/Evaluators/StaminaEvaluator";
import type {MonoStreak} from "../src/RulesetTaiko/Difficulty/Preprocessing/Colour/Data";
import {
    TaikoColourDifficultyPreprocessor,
    TaikoRhythmDifficultyPreprocessor
} from "../src/RulesetTaiko/Difficulty/Preprocessing/DifficultyPreprocessor";
import {TaikoDifficultyHitObject} from "../src/RulesetTaiko/Difficulty/Preprocessing/TaikoDifficultyHitObject";
import {Colour} from "../src/RulesetTaiko/Difficulty/Skills/Colour";
import {Reading} from "../src/RulesetTaiko/Difficulty/Skills/Reading";
import {Rhythm} from "../src/RulesetTaiko/Difficulty/Skills/Rhythm";
import {Stamina} from "../src/RulesetTaiko/Difficulty/Skills/Stamina";
import {DrumRoll, DrumRollTick} from "../src/RulesetTaiko/Objects/DrumRoll";
import {Hit} from "../src/RulesetTaiko/Objects/Hit";
import {Swell, SwellTick} from "../src/RulesetTaiko/Objects/Swell";
import {StrongNestedHitObject} from "../src/RulesetTaiko/Objects/TaikoStrongableHitObject";
import {sum} from "../src/Utils/Array";
import {toInt} from "../src/Utils/ConvertNumber";
import {DeltaTimeNormaliser, IntervalGroupingUtils} from "../src/Utils/TaikoUtils";
import {approximate} from "./TestUtils";

describe("Ruleset - osu!taiko", () => {
    describe("Beatmaps", () => {
        describe("TaikoBeatmapConverter", () => {
            const header = (mode: number) => [
                "osu file format v14",
                `[General]\nMode: ${mode}`,
                "[Difficulty]",
                "CircleSize:4\nApproachRate:9\nOverallDifficulty:8\nSliderMultiplier:1.4\nSliderTickRate:1",
                "[TimingPoints]\n0,500,4,2,0,60,1,0",
                "[HitObjects]"
            ].join("\n");

            function convert(hitObjects: string, mode: number = 1): Beatmap {
                const decoded = BeatmapDecoder.fromText(
                    [header(mode), hitObjects].join("\n")
                );

                return new WorkingBeatmap(decoded).getPlayableBeatmap(undefined, 1);
            }

            it("Each type converts to its taiko objects", () => {
                const beatmap = convert([
                    "100,100,1000,1,0",
                    "200,200,2000,2,0,L|300:200,1,140",
                    "256,192,4000,12,0,6000"
                ].join("\n"));

                expect(beatmap.hitObjects[0]).toBeInstanceOf(Hit);
                expect(beatmap.hitObjects[1]).toBeInstanceOf(DrumRoll);
                expect(beatmap.hitObjects[2]).toBeInstanceOf(Swell);
            });

            it("A taiko beatmap keeps its slider as rolls", () => {
                const beatmap = convert("200,200,2000,2,0,L|220:200,1,20", 1);
                expect(beatmap.hitObjects[0]).toBeInstanceOf(DrumRoll);
            });

            it("A short osu slider is drummed out as notes", () => {
                const beatmap = convert("200,200,2000,2,0,L|220:200,1,20", 0);

                expect(beatmap.hitObjects.length).toBeGreaterThan(1);
                expect(beatmap.hitObjects.every(h => h instanceof Hit)).toBeTruthy();
            });

            it("Simultaneous mania notes collapse to one", () => {
                const beatmap = convert(
                    "64,192,1000,1,0\n192,192,1000,1,0\n320,192,2000,1,0", 3
                );

                const hits = beatmap.hitObjects.filter(h => h instanceof Hit);

                expect(beatmap.hitObjects.length).toBe(2);
                expect(beatmap.hitObjects.map(h => h.startTime)).toEqual([1000, 2000]);
                expect(hits[0].isStrong).toBeTruthy();
                expect(hits[1].isStrong).toBeFalsy();
            });
        });
    });

    describe("Difficulty", () => {
        function buildDifficultyObjects(
            pattern: string, deltas?: number[], beatLength = 500
        ): TaikoDifficultyHitObject[] {
            const gaps = deltas ?? new Array<number>(pattern.length).fill(200);

            const notes: Hit[] = [];
            let time = 0;

            for (let i = 0; i < pattern.length; i++) {
                time += gaps[i];

                const hit = new Hit();
                hit.startTime = time;
                hit.samples = pattern[i] === "k"
                    ? [new HitSampleInfo("hitnormal"), new HitSampleInfo("hitclap")]
                    : [new HitSampleInfo("hitnormal")];

                notes.push(hit);
            }

            const timingPoint = new TimingControlPoint();
            timingPoint.beatLength = beatLength;

            const controlPoint = new ControlPointInfo();
            controlPoint.add(0, timingPoint);

            const difficulty = new BeatmapDifficulty();

            for (const note of notes)
                note.applyDefaults(controlPoint, difficulty);

            const objects: TaikoDifficultyHitObject[] = [];
            const centres: TaikoDifficultyHitObject[] = [];
            const rims: TaikoDifficultyHitObject[] = [];
            const allNotes: TaikoDifficultyHitObject[] = [];

            for (let i = 2; i < notes.length; i++) {
                objects.push(new TaikoDifficultyHitObject(
                    notes[i],
                    notes[i - 1],
                    1,
                    objects,
                    objects.length,
                    centres,
                    rims,
                    allNotes,
                    controlPoint,
                    difficulty.sliderMultiplier
                ));
            }

            return objects;
        }

        describe("TaikoCalculators", () => {
            const header = (od: number) =>
                [
                    "osu file format v14",
                    "[General]\nMode: 1",
                    "[Difficulty]",
                    `CircleSize:4\nApproachRate:9\nOverallDifficulty:${od}\nSliderMultiplier:1.4\nSliderTickRate:1`,
                    "[TimingPoints]\n0,300,4,2,0,60,1,0",
                    "[HitObjects]"
                ].join("\n");

            function beatmap(pattern: string, gap = 150, od = 7): WorkingBeatmap {
                const lines: string[] = [];

                for (let i = 0; i < pattern.length; i++) {
                    const sound = pattern[i] === "k" ? 8 : 0;
                    lines.push(`256,192,${1000 + toInt(i * gap)},1,${sound}`);
                }

                const decoded = BeatmapDecoder.fromText([
                    header(od), lines.join("\n")
                ].join("\n"));

                return new WorkingBeatmap(decoded);
            }

            function rate(pattern: string, gap = 150, od = 7, mods: Mod[] = []): DifficultyAttributes {
                const workingBeatmap = beatmap(pattern, gap, od);
                return new TaikoDifficultyCalculator(workingBeatmap).calculate(mods);
            }

            function perfectScore(pattern: string, gap = 150, od = 7, mods: Mod[] = []): PerformanceAttributes {
                const workingBeatmap = beatmap(pattern, gap, od);
                const attributes = new TaikoDifficultyCalculator(workingBeatmap).calculate(mods);
                const playableBeatmap = workingBeatmap.getPlayableBeatmap();
                const notes = playableBeatmap.hitObjects.filter(h => h instanceof Hit).length;

                const scoreInfo = new ScoreInfo(
                    playableBeatmap.beatmapInfo,
                    mods,
                    attributes.maxCombo,
                    1,
                    undefined,
                    new Map<HitResult, number>([
                        [HitResult.Great, notes]
                    ])
                );

                return new TaikoPerformanceCalculator().calculate(scoreInfo, attributes);
            }

            it("A beatmap is rated above zero", () => {
                const attributes = rate("dkdkdkdkdkdkdkdkdkdk") as TaikoDifficultyAttributes;

                expect(attributes.starRating).toBeGreaterThan(0);
                expect(attributes.maxCombo).toBe(20);
                expect(attributes.mechanicalDifficulty).toBeGreaterThan(0);
            });

            it("An empty beatmap is rated at nothing", () => {
                const decoded = BeatmapDecoder.fromText(header(7));
                const workingBeatmap = new WorkingBeatmap(decoded);
                const attributes = new TaikoDifficultyCalculator(workingBeatmap).calculate();

                expect(attributes.starRating).toBe(0);
                expect(attributes.maxCombo).toBe(0);
            });

            it("Faster notes are rated higher", () => {
                const slow = rate("dkdkdkdkdkdkdkdkdkdk", 300);
                const fast = rate("dkdkdkdkdkdkdkdkdkdk", 60);

                expect(fast.starRating).toBeGreaterThan(slow.starRating);
            });

            it("The skills add up to the star rating", () => {
                const attributes = rate("ddkkddkkddkkddkkddkk", 120) as TaikoDifficultyAttributes;
                const starRating = attributes.rhythmDifficulty + attributes.readingDifficulty +
                    attributes.colourDifficulty + attributes.staminaDifficulty;

                expect(starRating).toEqual(approximate(attributes.starRating, {rel: 1e-9}));
                expect(attributes.mechanicalDifficulty).toEqual(
                    approximate(attributes.colourDifficulty + attributes.staminaDifficulty, {rel: 1e-12})
                );
            });

            it("A single colour beatmap leans on mono stamina", () => {
                const single = rate("dddddddddddddddddddd", 100) as TaikoDifficultyAttributes;
                const alternating = rate("dkdkdkdkdkdkdkdkdkdk", 100) as TaikoDifficultyAttributes;

                expect(single.monoStaminaFactor).toBeGreaterThan(alternating.monoStaminaFactor);
            });

            it("Double time raises the rating", () => {
                const mods = [new TaikoModDoubleTime()];

                const plain = rate("dkdkdkdkdkdkdkdkdkdk", 150);
                const doubled = rate("dkdkdkdkdkdkdkdkdkdk", 150, undefined, mods);

                expect(doubled.starRating).toBeGreaterThan(plain.starRating);
            });

            it("Taiko hard rock tightens timing and speeds the playfield", () => {
                const difficulty = new BeatmapDifficulty();
                new TaikoModHardRock().applyToDifficulty(difficulty);

                expect(difficulty.overallDifficulty).toEqual(approximate(7));
                expect(difficulty.sliderMultiplier).toEqual(approximate(1.4 * (1.4 * 4 / 3)));
            });

            it("Taiko easy loosens timing and slows the playfield", () => {
                const difficulty = new BeatmapDifficulty();
                difficulty.drainRate = 6;
                difficulty.circleSize = 6;
                difficulty.overallDifficulty = 6;
                difficulty.approachRate = 6;

                new TaikoModEasy().applyToDifficulty(difficulty);

                expect(difficulty.overallDifficulty).toEqual(approximate(3));
                expect(difficulty.sliderMultiplier).toEqual(approximate(1.4 * 0.8));
            });

            it("A flawless play earns performance", () => {
                const perfAttributes = perfectScore("dkdkdkdkdkdkdkdkdkdk", 100) as TaikoPerformanceAttributes;

                expect(perfAttributes.pp).toBeGreaterThan(0);
                expect(perfAttributes.pp).toEqual(
                    approximate(perfAttributes.difficulty + perfAttributes.accuracy, {rel: 1e-12})
                );
                expect(perfAttributes.estimatedUnstableRate).toBeDefined();
            });

            it("Missing everything is worth nothing", () => {
                const workingBeatmap = beatmap("dkdkdkdkdkdkdkdkdkdk");
                const playableBeatmap = workingBeatmap.getPlayableBeatmap();
                const attributes = new TaikoDifficultyCalculator(workingBeatmap).calculate();

                const scoreInfo = new ScoreInfo(
                    playableBeatmap.beatmapInfo,
                    [],
                    0,
                    undefined,
                    undefined,
                    new Map<HitResult, number>([
                        [HitResult.Miss, 20]
                    ])
                );
                const perfAttributes = new TaikoPerformanceCalculator().calculate(scoreInfo, attributes) as TaikoPerformanceAttributes;

                expect(perfAttributes.estimatedUnstableRate).toBeUndefined();
                expect(perfAttributes.pp).toBe(0);
            });

            it("A tighter window reads as steadier timing", () => {
                const loose = perfectScore("dkdkdkdkdkdkdkdkdkdk", 100, 2) as TaikoPerformanceAttributes;
                const tight = perfectScore("dkdkdkdkdkdkdkdkdkdk", 100, 9) as TaikoPerformanceAttributes;

                expect(tight.estimatedUnstableRate!).toBeLessThan(loose.estimatedUnstableRate!);
                expect(tight.accuracy).toBeGreaterThan(loose.accuracy);
            });
        });

        describe("TaikoPreprocessing", () => {
            class Spaced implements HasInterval {
                constructor(
                    public readonly interval: number
                ) {
                }
            }

            class Delta {
                constructor(
                    public readonly deltaTime: number
                ) {
                }
            }

            it("A steady run forms one group", () => {
                const groups = IntervalGroupingUtils.groupByInterval(
                    Array.from({length: 5}, () => new Spaced(100))
                );

                expect(groups.length).toBe(1);
                expect(groups[0].length).toBe(5);
            });

            it("Spacings within the margin still count as steady", () => {
                const groups = IntervalGroupingUtils.groupByInterval(
                    [100, 102, 104, 101].map(i => new Spaced(i))
                );
                expect(groups.length).toBe(1);
            });

            it("A widening gap splits between the two spacings", () => {
                const groups = IntervalGroupingUtils.groupByInterval(
                    [100, 100, 100, 400, 400, 400].map(i => new Spaced(i))
                );
                expect(groups.map(g => g.length)).toEqual([3, 3]);
            });

            it("A narrowing gap splits one object earlier", () => {
                const groups = IntervalGroupingUtils.groupByInterval(
                    [400, 400, 400, 100, 100, 100].map(i => new Spaced(i))
                );
                expect(groups.map(g => g.length)).toEqual([2, 4]);
            });

            it("Near identical spacings are pulled onto one value", () => {
                const objects = [100, 102, 104, 300].map(d => new Delta(d)) as TaikoDifficultyHitObject[];
                const normalised = DeltaTimeNormaliser.normalise(objects, 5);

                expect(normalised.get(objects[0])).toBe(102);
                expect(normalised.get(objects[1])).toBe(102);
                expect(normalised.get(objects[2])).toBe(102);
                expect(normalised.get(objects[3])).toBe(300);
            });

            it("Colour runs break where the drum side changes", () => {
                const objects = buildDifficultyObjects("ddddkkkd");
                TaikoColourDifficultyPreprocessor.processAndAssign(objects);

                const runLengths: [MonoStreak, number][] = [];

                for (const hitObject of objects) {
                    const streak = hitObject.colourData.monoStreak!;
                    const lastStreak = runLengths.at(-1);

                    if (!lastStreak || streak !== lastStreak[0])
                        runLengths.push([streak, streak!.runLength]);
                }

                expect(runLengths.map(([, length]) => length)).toEqual([2, 3, 1]);
                expect(runLengths[0][0].hitType).toBe(HitType.Centre);
                expect(runLengths[1][0].hitType).toBe(HitType.Rim);
            });

            it("A repeated pattern records how long ago it appeared", () => {
                const repeated = buildDifficultyObjects("dkkdddkkkkd");
                TaikoColourDifficultyPreprocessor.processAndAssign(repeated);

                const intervals = repeated.map(
                    h => h.colourData.repeatingHitPattern!.repetitionInterval
                );

                expect(intervals.length).toBeGreaterThan(0);
                expect(intervals.every(i => i >= 1 && i <= 17)).toBeTruthy();
                expect(intervals.some(i => i <= 16)).toBeTruthy();
            });

            it("A pattern that never recurs is left past the maximum", () => {
                const objects = buildDifficultyObjects("ddkkkddd");
                TaikoColourDifficultyPreprocessor.processAndAssign(objects);

                const first = objects[0].colourData.repeatingHitPattern!;

                expect(first.previous).toBeUndefined();
                expect(first.repetitionInterval).toBe(17);
            });

            it("Spacing ratios snap to musical values", () => {
                const objects = buildDifficultyObjects(
                    "dddddd", [200, 200, 200, 100, 100, 100]
                );
                const ratios = objects.map(h => h.rhythmData.ratio);
                const allowed = [1, 0.5, 2, 1 / 3, 3, 1.5, 2 / 3, 1.25, 0.8];

                expect(ratios.every(r => allowed.includes(r))).toBeTruthy();
                expect(ratios).toEqual([1, 0.5, 1, 1]);
            });

            it("Every note lands in a rhythm and a pattern group", () => {
                const objects = buildDifficultyObjects("dkdkdkdk");
                TaikoRhythmDifficultyPreprocessor.processAndAssign(objects);

                for (const hitObject of objects) {
                    const rhythm = hitObject.rhythmData;

                    expect(rhythm.sameRhythmGroupedHitObjects).toBeDefined();
                    expect(rhythm.samePatternsGroupedHitObjects).toBeDefined();
                }

                const firstGroup = objects[0].rhythmData.sameRhythmGroupedHitObjects!;

                expect(firstGroup.previous).toBeUndefined();
                expect(firstGroup.interval).toBe(Infinity);
                expect(firstGroup.hitObjectIntervalRatio).toEqual(approximate(1));
            });
        });

        describe("TaikoSkills", () => {
            class NotHit extends HitObject {
            }

            function prepared(pattern: string, deltas?: number[]): TaikoDifficultyHitObject[] {
                const objects = buildDifficultyObjects(pattern, deltas);

                TaikoColourDifficultyPreprocessor.processAndAssign(objects);
                TaikoRhythmDifficultyPreprocessor.processAndAssign(objects);

                return objects;
            }

            function runSkill(skill: Skill, objects: TaikoDifficultyHitObject[]): number {
                for (const hitObject of objects)
                    skill.process(hitObject);

                return skill.difficultyValue;
            }

            it("Faster drumming costs more stamina", () => {
                const slow = prepared(
                    "dkdkdkdkdkdk", new Array(12).fill(300)
                );
                const fast = prepared(
                    "dkdkdkdkdkdk", new Array(12).fill(80)
                );

                const slowValue = runSkill(new Stamina([], false, false), slow);
                const fastValue = runSkill(new Stamina([], false, false), fast);

                expect(fastValue).toBeGreaterThan(slowValue);
            });

            it("Every note carries a base stamina cost", () => {
                const objects = prepared("dkdk");
                expect(StaminaEvaluator.evaluateDifficultyOf(objects[0])).toEqual(approximate(0.5));
            });

            it("A nearby colour change leaves only two fingers", () => {
                const alternating = prepared(
                    "dkdkdkdkdkdk", new Array(12).fill(100)
                );
                const single = prepared(
                    "dddddddddddd", new Array(12).fill(100)
                );

                const alternatingDifficulty = StaminaEvaluator.evaluateDifficultyOf(alternating.at(-1)!);
                const singleDifficulty = StaminaEvaluator.evaluateDifficultyOf(single.at(-1)!);

                expect(alternatingDifficulty).toBeGreaterThan(singleDifficulty);
            });

            it("Colour difficulty falls on the note that opens a pattern", () => {
                const objects = prepared("ddddkkkkddddkkkk");

                const changed = objects.filter(
                    h => ColourEvaluator.evaluateDifficultyOf(h) > 0
                );
                expect(changed.length).toBeGreaterThan(0);

                for (const hitObject of changed) {
                    const colour = hitObject.colourData;

                    expect(
                        colour.monoStreak?.firstHitObject === hitObject
                        || colour.alternatingMonoPattern?.firstHitObject === hitObject
                        || colour.repeatingHitPattern?.firstHitObject === hitObject
                    ).toBeTruthy();
                }
            });

            it("A pattern that keeps returning is worth less", () => {
                const repeated = prepared("ddkkddkkddkkddkk");
                const varied = prepared("dkkkddddkkddkdkd");

                const repeatedValue = runSkill(new Colour([]), repeated);
                const variedValue = runSkill(new Colour([]), varied);

                expect(repeatedValue).toBeLessThan(variedValue);
            });

            it("A steady rhythm scores no rhythm difficulty", () => {
                const steady = prepared(
                    "dddddddddddd", new Array(12).fill(200)
                );
                expect(runSkill(new Rhythm([]), steady)).toEqual(approximate(0));
            });

            it("A changing rhythm scores more than a steady one", () => {
                const steady = prepared(
                    "dddddddddddd", new Array(12).fill(200)
                );
                const changing = prepared(
                    "dddddddddddd", [
                        ...new Array(6).fill(200),
                        ...new Array(3).fill(125),
                        ...new Array(3).fill(200)
                    ]
                );

                const steadyValue = runSkill(new Rhythm([]), steady);
                const changingValue = runSkill(new Rhythm([]), changing);

                expect(changingValue).toBeGreaterThan(steadyValue);
            });

            it("Reading rates scroll speed rather than layout", () => {
                const slow = prepared(
                    "dkdkdkdkdkdk", new Array(12).fill(200)
                );
                for (const hitObject of slow)
                    hitObject.effectiveBPM = 120;

                const fast = prepared(
                    "dkdkdkdkdkdk", new Array(12).fill(200)
                );
                for (const hitObject of fast)
                    hitObject.effectiveBPM = 600;

                const fastDifficulty = ReadingEvaluator.evaluateDifficultyOf(fast[0]);
                const slowDifficulty = ReadingEvaluator.evaluateDifficultyOf(slow[0]);
                expect(fastDifficulty).toBeGreaterThan(slowDifficulty);

                const fastValue = runSkill(new Reading([]), fast);
                const slowValue = runSkill(new Reading([]), slow);
                expect(fastValue).toBeGreaterThan(slowValue);
            });

            it("Rhythm is gated by what the hands can manage", () => {
                const change = Array.from({length: 4}, () => [
                    ...new Array<number>(8).fill(200),
                    ...new Array<number>(4).fill(125)
                ]).flat();

                const survivingFraction = (scale: number) => {
                    const objects = prepared(
                        "d".repeat(change.length), change.map(d => d * scale)
                    );
                    const skill = new Rhythm([]);
                    const raw = sum(objects, h => RhythmEvaluator.evaluateDifficultyOf(h));

                    // @ts-expect-error
                    const gated = sum(objects, h => skill.strainValueOf(h));

                    expect(raw).toBeGreaterThan(0);
                    return gated / raw;
                };

                const fast = survivingFraction(0.15);
                const ordinary = survivingFraction(1);
                const slow = survivingFraction(5);

                expect(ordinary).toBeLessThan(fast);
                expect(ordinary).toBeGreaterThan(slow);
                expect(fast).toBeGreaterThan(0.5);
                expect(slow).toBeLessThan(0.1);
            });

            it("A note outside a colour run reports no position", () => {
                const objects = prepared("dkdkdk");

                const hitObject = objects[0];
                expect(hitObject.colourData.getMonoStreakIndex(hitObject)).toBe(0);

                hitObject.colourData.monoStreak = objects.at(-1)?.colourData.monoStreak;
                expect(hitObject.colourData.getMonoStreakIndex(hitObject)).toBe(-1);
            });

            it("A spinner costs nothing on any skill", () => {
                const objects = prepared("dkdk");

                const hitObject = objects.at(-1)!;
                hitObject.baseObject = new NotHit();

                const staminaDifficulty = StaminaEvaluator.evaluateDifficultyOf(hitObject);
                const rhythmDifficulty = RhythmEvaluator.evaluateDifficultyOf(hitObject);

                expect(staminaDifficulty).toBe(0);
                expect(rhythmDifficulty).toBe(0);
            });

            it("Single colour stamina ignores the relief of switching hands", () => {
                const objects = prepared(
                    "dddddddddddddddd", new Array(16).fill(100)
                );

                const both = runSkill(new Stamina([], false, false), objects);
                const single = runSkill(new Stamina([], true, false), objects);

                expect(single).toBeLessThan(both);
                expect(Number.isNaN(single)).toBeFalsy();
            });
        });
    });

    describe("Objects", () => {
        describe("TaikoObjects", () => {
            it("The drum side comes from the samples", () => {
                const centre = new Hit();
                centre.startTime = 1000;
                centre.samples = [new HitSampleInfo(HitSampleInfo.hit_normal)];

                expect(centre.type).toBe(HitType.Centre);

                const rim = new Hit();
                rim.startTime = 1000;
                rim.samples = [new HitSampleInfo(HitSampleInfo.hit_normal), new HitSampleInfo(HitSampleInfo.hit_clap)];

                expect(rim.type).toBe(HitType.Rim);
            });

            it("A finish sample makes a note strong", () => {
                const note = new Hit();
                note.startTime = 1000;
                note.samples = [new HitSampleInfo(HitSampleInfo.hit_normal), new HitSampleInfo(HitSampleInfo.hit_finish)];

                expect(note.isStrong).toBeTruthy();

                note.applyDefaults(new ControlPointInfo(), new BeatmapDifficulty());

                expect(note.nestedHitObjects.length).toBe(1);
                expect(note.nestedHitObjects[0]).toBeInstanceOf(StrongNestedHitObject);
            });

            it("Marking a note strong adds the sample", () => {
                const note = new Hit();
                note.startTime = 1000;
                note.samples = [new HitSampleInfo(HitSampleInfo.hit_normal)];

                expect(note.isStrong).toBeFalsy();

                note.isStrong = true;

                expect(note.isStrong).toBeTruthy();
                expect(note.samples.some(s => s.name === HitSampleInfo.hit_finish)).toBeTruthy();
            });

            it("A note with its own sample file cannot be made strong", () => {
                const note = new Hit();
                note.startTime = 1000;
                note.samples = [new FileHitSampleInfo("normal-hitnormal.wav", 100)];

                expect(note.isStrong).toBeFalsy();

                note.isStrong = true;

                expect(note.isStrong, "A file sample cannot carry the finish sound").toBeFalsy();
                expect(note.samples.some(s => s.name === HitSampleInfo.hit_finish)).toBeFalsy();
            });

            it("A drum roll places a tick per beat subdivision", () => {
                const timingPoint = new TimingControlPoint();
                timingPoint.beatLength = 500;

                const controlPoint = new ControlPointInfo();
                controlPoint.add(0, timingPoint);

                const roll = new DrumRoll();
                roll.startTime = 0;
                roll.duration = 1000;
                roll.samples = [new HitSampleInfo(HitSampleInfo.hit_normal)];
                roll.applyDefaults(controlPoint, new BeatmapDifficulty());

                expect(roll.tickRate).toBe(4);

                const ticks = roll.nestedHitObjects.filter(n => n instanceof DrumRollTick);

                expect(ticks.length).toBe(9);
                expect(ticks[0].firstTick).toBeTruthy();
                expect(ticks.slice(1).some(t => t.firstTick)).toBeFalsy();
                expect(ticks[1].startTime - ticks[0].startTime).toEqual(approximate(125));
            });

            it("Only a tick rate of three is honoured", () => {
                const timingPoint = new TimingControlPoint();
                timingPoint.beatLength = 500;

                const controlPoint = new ControlPointInfo();
                controlPoint.add(0, timingPoint);

                const rates = [
                    {tickRate: 1, expected: 4},
                    {tickRate: 2, expected: 4},
                    {tickRate: 3, expected: 3},
                    {tickRate: 4, expected: 4}
                ];

                for (const {tickRate, expected} of rates) {
                    const difficulty = new BeatmapDifficulty();
                    difficulty.sliderTickRate = tickRate;

                    const roll = new DrumRoll();
                    roll.startTime = 0;
                    roll.duration = 500;
                    roll.applyDefaults(controlPoint, difficulty);

                    expect(roll.tickRate, `TickRate: ${tickRate}`).toBe(expected);
                }
            });

            it("A swell nests one tick per required hit", () => {
                const swell = new Swell();
                swell.startTime = 0;
                swell.duration = 2000;
                swell.requiredHits = 7;
                swell.applyDefaults(new ControlPointInfo(), new BeatmapDifficulty());

                const ticks = swell.nestedHitObjects.filter(n => n instanceof SwellTick);

                expect(ticks.length).toBe(7);
                expect(ticks.every(t => t.startTime === swell.startTime)).toBeTruthy();
            });
        });
    });
});