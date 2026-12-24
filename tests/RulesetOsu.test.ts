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

import {basename} from "node:path";
import {describe, expect, it} from "vitest";
import type {Beatmap, DifficultyAttributes, Mod, OsuDifficultyAttributes, OsuPerformanceAttributes} from "../src";
import {
    BeatmapDecoder, BeatmapDifficulty, HitResult,ModScoreV2, 
    OsuDifficultyCalculator,
    OsuModAutopilot,
    OsuModClassic,
    OsuModDoubleTime,
    OsuModEasy,
    OsuModFlashlight,
    OsuModHardRock,
    OsuModHidden,
    OsuModNoFail,
    OsuModRelax,
    OsuPerformanceCalculator,
    ScoreInfo,
    WorkingBeatmap 
} from "../src";
import type {HasSliderVelocity} from "../src/Interfaces/HitObjects/HasSliderVelocity";
import {ControlPointInfo} from "../src/Parse/Sections/ControlPointInfo";
import {TimingControlPoint} from "../src/Parse/Sections/ControlPoints/TimingControlPoint";
import type {ConvertCircle} from "../src/Ruleset/Objects/ConvertHitObject";
import type {HitObject} from "../src/Ruleset/Objects/HitObject";
import {HitWindows} from "../src/Ruleset/Score/HitWindows";
import {OsuDifficultyHitObject} from "../src/RulesetOsu/Difficulty/OsuDifficultyHitObject";
import {HitCircle, OsuHitObject} from "../src/RulesetOsu/Objects/OsuHitObject";
import {Slider, SliderHeadCircle, SliderTailCircle} from "../src/RulesetOsu/Objects/Slider";
import {Spinner, SpinnerBonusTick, SpinnerTick} from "../src/RulesetOsu/Objects/Spinner";
import {OsuHitWindows} from "../src/RulesetOsu/Score/OsuHitWindows";
import {OsuLegacyScoreSimulator} from "../src/RulesetOsu/Score/OsuLegacyScoreSimulator";
import {toInt} from "../src/Utils/ConvertNumber";
import {RulesetExtensions} from "../src/Utils/RulesetExtensions";
import {Vector2} from "../src/Utils/Vector2";
import {approximate, beatmapFiles} from "./TestUtils";

describe("Ruleset - osu!standard", () => {
    describe("Beatmaps", () => {
        describe("Converted Beatmaps", () => {
            const maniaBeatmap = [
                "osu file format v14",
                "[General]\nMode: 3\nStackLeniency: 0.7",
                "[Difficulty]\nCircleSize:5\nApproachRate:9\nOverallDifficulty:8\nSliderMultiplier:1.4\nSliderTickRate:1",
                "[TimingPoints]\n0,500,4,2,0,60,1,0",
                "[HitObjects]",
                "51,192,1000,1,0",
                "153,192,1500,128,0,2500:0:0:0:0:",
                "460,192,3000,1,0"
            ].join("\n");

            function convert(text: string): WorkingBeatmap {
                const decoded = BeatmapDecoder.fromText(text);
                return new WorkingBeatmap(decoded);
            }

            it("A hold note becomes a spinner", () => {
                const beatmap = convert(maniaBeatmap).getPlayableBeatmap(undefined, 0);

                expect(beatmap.hitObjects[0]).toBeInstanceOf(HitCircle);
                expect(beatmap.hitObjects[1]).toBeInstanceOf(Spinner);
                expect(beatmap.hitObjects[2]).toBeInstanceOf(HitCircle);

                const spinner = beatmap.hitObjects[1] as Spinner;

                expect(spinner.endTime).toBe(2500);
                expect(spinner.position).toEqual(new Vector2(153, 192));
            });

            it("A spinner is never moved by stacking", () => {
                const stacked = [
                    "osu file format v5",
                    "[General]\nMode: 1\nStackLeniency: 0.7",
                    "[Difficulty]\nCircleSize:5\nApproachRate:9\nOverallDifficulty:8\nSliderMultiplier:1.4\nSliderTickRate:1",
                    "[TimingPoints]\n0,500,4,2,0,60,1,0",
                    "[HitObjects]",
                    ...Array.from({length: 8}, (_, i) =>
                        `256,192,${1000 + i * 50},1,0`),
                    "256,192,1400,12,0,2000"
                ].join("\n");

                const beatmap = convert(stacked).getPlayableBeatmap(undefined, 0);

                const spinner = beatmap.hitObjects.find(h => h instanceof Spinner)!;
                expect(spinner).toBeDefined();

                expect(spinner.stackOffset).toEqual(Vector2.zero);
                expect(spinner.stackedPosition).toEqual(spinner.position);

                const circles = beatmap.hitObjects.filter(h => h instanceof HitCircle);
                expect(
                    circles.some(c => c.stackHeight !== 0), "expected the circle to stack."
                ).toBeTruthy();
            });

            it("Pre v6 stacking advances by start time", () => {
                const text = [
                    "osu file format v5",
                    "[General]\nMode: 0\nStackLeniency: 0.7",
                    "[Difficulty]\nCircleSize:4\nApproachRate:9\nOverallDifficulty:8\nSliderMultiplier:1.4\nSliderTickRate:1",
                    "[TimingPoints]\n0,500,4,2,0,60,1,0",
                    "[HitObjects]",
                    "100,100,1000,1,0",
                    "100,100,1200,1,0",
                    "100,100,1400,1,0"
                ].join("\n");

                const beatmap = convert(text).getPlayableBeatmap(undefined, 0);
                const heights = beatmap.hitObjects
                    .filter(h => h instanceof OsuHitObject)
                    .map(o => o.stackHeight);

                expect(heights).toEqual([2, 1, 0]);
            });

            it("Every mode can be rated as osu", () => {
                for (const mode of [0, 1, 2, 3]) {
                    const text = maniaBeatmap.replace("Mode: 3", `Mode: ${mode}`);
                    const beatmap = convert(text);
                    const attributes = new OsuDifficultyCalculator(beatmap).calculate();

                    expect(attributes.starRating, `mode ${mode} rated as zero`).toBeGreaterThan(0);
                    expect(attributes.maxCombo).toBeGreaterThan(0);
                }
            });
        });

        describe("OsuBeatmapConverter", () => {
            const simpleMap = [
                "osu file format v14",
                "[General]\nMode: 0\nStackLeniency: 0.7",
                "[Difficulty]\nCircleSize:4\nApproachRate:9\nOverallDifficulty:8\nSliderMultiplier:1.4\nSliderTickRate:1",
                "[TimingPoints]\n0,500,4,2,0,60,1,0",
                "[HitObjects]",
                "100,100,1000,1,0",
                "200,200,2000,2,0,L|300:200,1,140",
                "256,192,3000,12,0,5000"
            ].join("\n");

            function convert(text: string): Beatmap {
                const decoded = BeatmapDecoder.fromText(text);
                return new WorkingBeatmap(decoded).getPlayableBeatmap();
            }

            it("Each type converts to its osu object", () => {
                const beatmap = convert(simpleMap);

                expect(beatmap.hitObjects[0]).toBeInstanceOf(HitCircle);
                expect(beatmap.hitObjects[1]).toBeInstanceOf(Slider);
                expect(beatmap.hitObjects[2]).toBeInstanceOf(Spinner);
            });

            it("Slider velocity follows beat length", () => {
                const beatmap = convert(simpleMap);
                const slider = beatmap.hitObjects[1] as Slider;

                expect(slider.velocity).toEqual(approximate(100 * 1.4 / 500));
            });

            it("Slider generates head and tail", () => {
                const beatmap = convert(simpleMap);
                const nested = beatmap.hitObjects[1].nestedHitObjects as OsuHitObject[];

                expect(nested.some(n => n instanceof SliderHeadCircle)).toBeTruthy();
                expect(nested.some(n => n instanceof SliderTailCircle)).toBeTruthy();
            });

            it("Spinner generates spin ticks", () => {
                const beatmap = convert(simpleMap);
                const spinner = beatmap.hitObjects[2] as Spinner;

                expect(spinner.spinsRequired).toBeGreaterThan(0);
                expect(spinner.nestedHitObjects.length).toBe(spinner.spinsRequired + spinner.maximumBonusSpins + 2);
                expect(spinner.spinsRequiredForBonus).toBe(spinner.spinsRequired + 2);

                const plain = spinner.nestedHitObjects.filter(
                    n => n instanceof SpinnerTick && !(n instanceof SpinnerBonusTick)
                ).length;

                expect(plain).toBe(spinner.spinsRequiredForBonus);
            });

            it("Every bundled osu beatmap converts", async () => {
                let anyConverted = false;

                for (const path of beatmapFiles()) {
                    const decoded = await BeatmapDecoder.fromPath(path);
                    if (decoded.beatmapInfo.ruleset.ID !== 0)
                        continue;

                    const converted = new WorkingBeatmap(decoded).getPlayableBeatmap();
                    expect(converted.hitObjects.length).toBeGreaterThan(0);
                    anyConverted = true;
                }

                expect(anyConverted).toBeTruthy();
            });

            it("Combo indices are assigned", () => {
                const beatmap = convert(simpleMap);
                const hitObjects = beatmap.hitObjects as OsuHitObject[];

                expect(hitObjects[0].newCombo).toBeTruthy();
                expect(hitObjects[0].indexInCurrentCombo).toBe(0);
                expect(hitObjects[1].indexInCurrentCombo).toBe(1);
            });
        });
    });

    describe("Difficulty", () => {
        describe("OsuDifficultyCalculator", () => {
            async function diffAttributes(path: string, mods: Mod[] = []): Promise<DifficultyAttributes> {
                const decoded = await BeatmapDecoder.fromPath(path);
                const workingBeatmap = new WorkingBeatmap(decoded);

                return new OsuDifficultyCalculator(workingBeatmap).calculate(mods);
            }

            async function osuFiles(beatmapFiles: string[]): Promise<string[]> {
                const files: string[] = [];

                for (const path of beatmapFiles) {
                    const decoded = await BeatmapDecoder.fromPath(path);

                    if (decoded.beatmapInfo.ruleset.ID === 0)
                        files.push(path);
                }

                return files;
            }

            it("Every osu beatmap gets a plausible star rating", async () => {
                const files = await osuFiles(beatmapFiles());
                expect(files.length).toBeGreaterThan(0);

                for (const path of files) {
                    const attributes = await diffAttributes(path);

                    expect(Number.isFinite(attributes.starRating)).toBeTruthy();
                    expect(attributes.starRating).toBeGreaterThan(0);
                    expect(attributes.starRating).toBeLessThan(15);
                    expect(attributes.maxCombo).toBeGreaterThan(0);
                }
            });

            it("Star rating components are populated", async () => {
                const files = await osuFiles(beatmapFiles());
                expect(files.length).toBeGreaterThan(0);

                for (const path of files) {
                    const attributes = await diffAttributes(path) as OsuDifficultyAttributes;

                    expect(attributes.aimDifficulty).toBeGreaterThan(0);
                    expect(attributes.speedDifficulty).toBeGreaterThan(0);
                    expect(attributes.sliderFactor).toBeGreaterThan(0);
                    expect(attributes.hitCircleCount + attributes.sliderCount).toBeGreaterThan(0);
                }
            });

            it("Flashlight only counts with the mod", async () => {
                const files = await osuFiles(beatmapFiles());
                const path = files[0];
                const flashlightMod = [new OsuModFlashlight()];

                expect(
                    (await diffAttributes(path) as OsuDifficultyAttributes).flashlightDifficulty
                ).toBeUndefined();

                expect(
                    (await diffAttributes(path, flashlightMod) as OsuDifficultyAttributes).flashlightDifficulty
                ).toBeGreaterThan(0);
            });

            it("Rate increasing mods raise the star rating", async () => {
                const files = await osuFiles(beatmapFiles());
                const path = files[0];
                const withRateMod = [new OsuModDoubleTime()];

                expect((await diffAttributes(path, withRateMod)).starRating)
                    .toBeGreaterThan((await diffAttributes(path)).starRating);
            });

            it("Cognition falls back to whichever side is present", () => {
                expect(OsuDifficultyCalculator.sumCognitionDifficulty(0, 5)).toBe(5);
                expect(OsuDifficultyCalculator.sumCognitionDifficulty(5, 0)).toBe(5);
                expect(OsuDifficultyCalculator.sumCognitionDifficulty(5, 5)).toBeGreaterThan(5);
            });

            it("Empty beatmap has no difficulty", () => {
                const decoded = BeatmapDecoder.fromText(
                    [
                        "osu file format v14",
                        "[General]",
                        "Mode: 0",
                        "[HitObjects]"
                    ].join("\n")
                );
                const workingBeatmap = new WorkingBeatmap(decoded);

                expect(new OsuDifficultyCalculator(workingBeatmap).calculate().starRating).toBe(0);
            });
        });

        describe("OsuDifficultyHitObject", () => {
            const twoCircles = [
                "osu file format v14",
                "[General]",
                "Mode: 0",
                "[Difficulty]",
                "CircleSize:5\nApproachRate:5\nOverallDifficulty:5\nSliderMultiplier:1.4\nSliderTickRate:1",
                "[TimingPoints]",
                "0,500,4,2,0,60,1,0",
                "[HitObjects]",
                "100,100,1000,1,0",
                "200,100,1500,1,0"
            ].join("\n");

            const fourCirclesRightAngle = [
                "osu file format v14",
                "[General]",
                "Mode: 0",
                "[Difficulty]",
                "CircleSize:5\nApproachRate:5\nOverallDifficulty:5\nSliderMultiplier:1.4\nSliderTickRate:1",
                "[TimingPoints]",
                "0,500,4,2,0,60,1,0",
                "[HitObjects]",
                "50,50,500,1,0",
                "100,100,1000,1,0",
                "200,100,1500,1,0",
                "200,200,2000,1,0"
            ].join("\n");

            function difficultyObjects(text: string, clockRate = 1): OsuDifficultyHitObject[] {
                const decoded = BeatmapDecoder.fromText(text);
                const playableBeatmap = new WorkingBeatmap(decoded).getPlayableBeatmap();

                const objects: OsuDifficultyHitObject[] = [];
                for (let i = 1; i < playableBeatmap.hitObjects.length; i++)
                    objects.push(new OsuDifficultyHitObject(
                        playableBeatmap.hitObjects[i],
                        playableBeatmap.hitObjects[i - 1],
                        clockRate,
                        objects,
                        objects.length
                    ));

                return objects;
            }

            it("Distance is normalised to radius fifty", () => {
                const objects = difficultyObjects(twoCircles);
                const circle = objects[0].baseObject;
                const expected = 100 * (OsuDifficultyHitObject.normalised_radius / circle.radius);

                expect(objects[0].lazyJumpDistance).toEqual(approximate(expected, {rel: 1e-6}));
            });

            it("Delta time respects the clock rate", () => {
                const normal = difficultyObjects(twoCircles);
                const fast = difficultyObjects(twoCircles, 1.5);

                expect(normal[0].deltaTime).toEqual(approximate(500));
                expect(fast[0].deltaTime).toEqual(approximate(500 / 1.5));
            });

            it("Delta time never falls below the minimum", () => {
                const stacked = [
                    "osu file format v14",
                    "[General]",
                    "Mode: 0",
                    "[Difficulty]",
                    "CircleSize:5\nApproachRate:5\nOverallDifficulty:5\nSliderMultiplier:1.4\nSliderTickRate:1",
                    "[TimingPoints]",
                    "0,500,4,2,0,60,1,0",
                    "[HitObjects]",
                    "100,100,1000,1,0",
                    "300,300,1000,1,0"
                ].join("\n");

                const objects = difficultyObjects(stacked);
                expect(objects[0].adjustedDeltaTime).toBe(OsuDifficultyHitObject.min_delta_time);
            });

            it("Right angle pattern measures ninety degrees", () => {
                const objects = difficultyObjects(fourCirclesRightAngle);

                expect(objects[2].angle).toBeDefined();
                expect(objects[2].angle!).toEqual(approximate(Math.PI / 2));
            });

            it("Angles need two preceding objects", () => {
                const objects = difficultyObjects(fourCirclesRightAngle);

                expect(objects[0].angle).toBeUndefined();
                expect(objects[1].angle).toBeUndefined();
            });

            it("Slider tracks cursor travel", () => {
                const withSlider = [
                    "osu file format v14",
                    "[General]",
                    "Mode: 0",
                    "[Difficulty]",
                    "CircleSize:5\nApproachRate:5\nOverallDifficulty:5\nSliderMultiplier:1.4\nSliderTickRate:1",
                    "[TimingPoints]",
                    "0,500,4,2,0,60,1,0",
                    "[HitObjects]",
                    "50,50,1000,1,0",
                    "100,100,2000,2,0,L|300:100,1,200"
                ].join("\n");

                const objects = difficultyObjects(withSlider);

                const sliderObject = objects.find(
                    o => o.baseObject instanceof Slider
                )!;
                expect(sliderObject).toBeDefined();

                expect(sliderObject.lazyTravelDistance).toBeGreaterThan(0);
                expect(sliderObject.travelTime).toBeGreaterThanOrEqual(OsuDifficultyHitObject.min_delta_time);
                expect(sliderObject.lazyEndPosition).toBeDefined();
            });

            it("Small circle bonus only applies below thirty", () => {
                const normal = difficultyObjects(twoCircles);
                expect(normal[0].smallCircleBonus).toEqual(approximate(1));

                const small = difficultyObjects(
                    twoCircles.replace("CircleSize:5", "CircleSize:7")
                );
                expect(small[0].smallCircleBonus).toBeGreaterThan(1);
            });
        });

        describe("OsuLegacyScoreSimulator", () => {
            const golden = [
                {
                    path: "Kenji Ninuma - DISCOPRINCE (peppy) [Normal].osu",
                    peppyStars: 4,
                    nestedScore: 115.4639175257732,
                    comboScore: 1416576
                },
                {
                    path: "3rd Coast - Coastal Tempo (peppy) [Hard].osu",
                    peppyStars: 4,
                    nestedScore: 28.636363636363637,
                    comboScore: 1518000
                }
            ];

            const legacyPlays = [
                {
                    combo: 314,
                    misses: 0,
                    great: 194,
                    legacyTotal: 1474776,
                    accuracy: 1,
                    pp: 34.209837117751626
                },
                {
                    combo: 282,
                    misses: 0,
                    great: 194,
                    legacyTotal: 1209316,
                    accuracy: 1,
                    pp: 34.209837117751626
                },
                {
                    combo: 219,
                    misses: 1,
                    great: 193,
                    legacyTotal: 884865,
                    accuracy: 0.9948453608247423,
                    pp: 29.39506791603259
                },
                {
                    combo: 125,
                    misses: 5,
                    great: 189,
                    legacyTotal: 442432,
                    accuracy: 0.9742268041237113,
                    pp: 18.258804144556144
                },
                {
                    combo: 31,
                    misses: 20,
                    great: 174,
                    legacyTotal: 73738,
                    accuracy: 0.8969072164948454,
                    pp: 5.25604892536091
                }
            ];

            async function diffAttributes(
                path: string, mods: Mod[] = []
            ): Promise<{ beatmap: Beatmap<HitObject>, attributes: DifficultyAttributes }> {
                const decoded = await BeatmapDecoder.fromPath(path);
                const workingBeatmap = new WorkingBeatmap(decoded);

                return {
                    beatmap: decoded,
                    attributes: new OsuDifficultyCalculator(workingBeatmap).calculate(mods)
                };
            }

            it("The score figure is worked out at decimal precision", () => {
                const difficulty = new BeatmapDifficulty();
                difficulty.drainRate = 3.3;
                difficulty.overallDifficulty = 3.3;
                difficulty.circleSize = 3.3;

                expect(RulesetExtensions.calculateDifficultyPeppyStars(difficulty, 317, 37))
                    .toBe(3);
            });

            it("A beatmap with no drain time is treated as dense", () => {
                const difficulty = new BeatmapDifficulty();
                difficulty.drainRate = 0;
                difficulty.overallDifficulty = 0;
                difficulty.circleSize = 0;


                expect(RulesetExtensions.calculateDifficultyPeppyStars(difficulty, 100, 0))
                    .toBe(2);
            });

            it.each(
                golden.map(c => ({...c, id: c.path.split(" - ")[0]}))
            )("beatmap matches osu! ($id)", async ({path, peppyStars, nestedScore, comboScore}) => {
                const filepath = beatmapFiles().find(f => basename(f) === path)!;
                expect(filepath).toBeDefined();

                const {attributes} = await diffAttributes(filepath);
                const osuAttributes = attributes as OsuDifficultyAttributes;

                expect(osuAttributes.legacyScoreBaseMultiplier).toBe(peppyStars);
                expect(osuAttributes.nestedScorePerObject).toEqual(nestedScore);
                expect(osuAttributes.maximumLegacyComboScore).toBe(comboScore);
            });

            it("The simulated combo never exceeds the beatmap s own", async () => {
                const path = beatmapFiles().find(
                    f => basename(f).startsWith("Kenji Ninuma - DISCOPRINCE")
                )!;
                expect(path).toBeDefined();

                const decoded = await BeatmapDecoder.fromPath(path);
                const workingBeatmap = new WorkingBeatmap(decoded);
                const playableBeatmap = workingBeatmap.getPlayableBeatmap();
                const simulated = new OsuLegacyScoreSimulator().simulate(workingBeatmap, playableBeatmap);

                expect(simulated.maxCombo).toBe(playableBeatmap.maxCombo);
                expect(simulated.accuracyScore).toBeGreaterThan(0);
            });

            it.each([
                {acronym: "NM", mods: [], expected: 1},
                {acronym: "NF", mods: [new OsuModNoFail()], expected: 0.5},
                {acronym: "EZ", mods: [new OsuModEasy()], expected: 0.5},
                {acronym: "HD", mods: [new OsuModHidden()], expected: 1.06},
                {acronym: "HR", mods: [new OsuModHardRock()], expected: 1.06},
                {acronym: "HRSV2", mods: [new OsuModHardRock(), new ModScoreV2()], expected: 1.10},
                {acronym: "DT", mods: [new OsuModDoubleTime()], expected: 1.12},
                {acronym: "HDHR", mods: [new OsuModHidden(), new OsuModHardRock()], expected: 1.06 * 1.06}
            ])
            ("The mods scales an old score ($acronym)", ({mods, expected}) => {
                expect(new OsuLegacyScoreSimulator().getLegacyScoreMultiplier(mods)).toEqual(expected);
            });

            it("Relax and auto pilot scored nothing at all", () => {
                expect(new OsuLegacyScoreSimulator().getLegacyScoreMultiplier([new OsuModRelax()])).toBe(0);
                expect(new OsuLegacyScoreSimulator().getLegacyScoreMultiplier([new OsuModAutopilot()])).toBe(0);
            });

            it.each(legacyPlays)
            ("An old score pays what osu pays (combo$combo-miss$misses)",
                async ({combo, misses, great, legacyTotal, accuracy, pp}) => {
                    const path = beatmapFiles().find(
                        f => basename(f).startsWith("Kenji Ninuma - DISCOPRINCE")
                    )!;

                    const mods = [new OsuModClassic()];
                    const {beatmap, attributes} = await diffAttributes(path, mods);

                    const scoreInfo = new ScoreInfo(
                        beatmap.beatmapInfo,
                        mods,
                        combo,
                        accuracy,
                        legacyTotal,
                        new Map([
                            [HitResult.Great, great],
                            [HitResult.Miss, misses]
                        ])
                    );

                    expect(new OsuPerformanceCalculator().calculate(scoreInfo, attributes).pp).toEqual(pp);
                });

            it("A perfect score can hide no combo breaks", async () => {
                const path = beatmapFiles().find(
                    f => basename(f).startsWith("Kenji Ninuma - DISCOPRINCE")
                )!;
                const mods = [new OsuModClassic()];
                const {beatmap, attributes} = await diffAttributes(path, mods);

                const ppFor = (legacyTotal: number, combo: number) => {
                    const score = new ScoreInfo(
                        beatmap.beatmapInfo,
                        mods,
                        combo,
                        1,
                        legacyTotal,
                        new Map<HitResult, number>([
                            [HitResult.Great, 194]
                        ])
                    );
                    return new OsuPerformanceCalculator().calculate(score, attributes).pp;
                };

                expect(ppFor(1474776, 314)).toEqual(ppFor(1209316, 282));
            });

            it("A score that dropped judgments is read from its total", async () => {
                const path = beatmapFiles().find(
                    f => basename(f).startsWith("Kenji Ninuma - DISCOPRINCE")
                )!;
                const mods = [new OsuModClassic()];
                const {beatmap, attributes} = await diffAttributes(path, mods);

                const calculate = (legacyTotalScore: number) => {
                    const score = new ScoreInfo(
                        beatmap.beatmapInfo,
                        mods,
                        150,
                        0.9656357388316151,
                        legacyTotalScore,
                        new Map<HitResult, number>([
                            [HitResult.Great, 184],
                            [HitResult.Ok, 10],
                        ])
                    );
                    return new OsuPerformanceCalculator().calculate(score, attributes) as OsuPerformanceAttributes;
                };

                const highScore = calculate(753898);
                const lowScore = calculate(469897);

                expect(lowScore.effectiveMissCount).toBeGreaterThan(highScore.effectiveMissCount);
                expect(highScore.pp).toBeGreaterThan(lowScore.pp);
            });
        });

        describe("OsuDifficultyPerformance", () => {
            async function diffAttributes(
                path: string, mods: Mod[] = []
            ): Promise<{ workingBeatmap: WorkingBeatmap, attributes: DifficultyAttributes }> {
                const decoded = await BeatmapDecoder.fromPath(path);
                const workingBeatmap = new WorkingBeatmap(decoded);

                return {
                    workingBeatmap,
                    attributes: new OsuDifficultyCalculator(workingBeatmap).calculate(mods)
                };
            }

            function scoreInfo(
                workingBeatmap: WorkingBeatmap,
                attributes: DifficultyAttributes,
                mods: Mod[] = [],
                accuracy = 1,
                combo?: number,
                misses = 0,
                ok = 0
            ): ScoreInfo {
                const beatmap = workingBeatmap.beatmap;
                const totalObjects = beatmap.hitObjects.length;
                const osuAttributes = attributes as OsuDifficultyAttributes;

                return new ScoreInfo(
                    beatmap.beatmapInfo,
                    mods,
                    combo !== undefined ? combo : attributes.maxCombo,
                    accuracy,
                    undefined,
                    new Map<HitResult, number>([
                        [HitResult.Great, totalObjects - misses - ok],
                        [HitResult.Ok, ok],
                        [HitResult.Miss, misses],
                        [HitResult.SliderTailHit, osuAttributes.sliderCount]
                    ])
                );
            }

            async function osuFiles(beatmapFiles: string[]): Promise<string[]> {
                const files: string[] = [];
                for (const path of beatmapFiles) {
                    const decoded = await BeatmapDecoder.fromPath(path);

                    if (decoded.beatmapInfo.ruleset.ID === 0)
                        files.push(path);
                }

                return files;
            }

            it("Hit windows are floored and narrowed", () => {
                const hitWindows = new OsuHitWindows();
                hitWindows.setDifficulty(7);

                expect(hitWindows.windowFor(HitResult.Great)).toEqual(approximate(37.5));
                expect(hitWindows.windowFor(HitResult.Ok)).toEqual(approximate(83.5));
                expect(hitWindows.windowFor(HitResult.Meh)).toEqual(approximate(129.5));
                expect((79.5 - hitWindows.windowFor(HitResult.Great)) / 6).toEqual(approximate(7));

                hitWindows.setDifficulty(7.3);

                expect(hitWindows.windowFor(HitResult.Great)).toEqual(approximate(35.5));
                expect(hitWindows.windowFor(HitResult.Ok)).toEqual(approximate(80.5));
                expect(hitWindows.windowFor(HitResult.Meh)).toEqual(approximate(126.5));
            });

            it("Perfect score scores something", async () => {
                const files = await osuFiles(beatmapFiles());
                const {workingBeatmap, attributes} = await diffAttributes(files[0]);
                const result = new OsuPerformanceCalculator().calculate(
                    scoreInfo(workingBeatmap, attributes), attributes
                ) as OsuPerformanceAttributes;

                expect(result.pp).toBeGreaterThan(0);
                expect(result.aim).toBeGreaterThan(0);
                expect(result.speed).toBeGreaterThan(0);
                expect(result.accuracy).toBeGreaterThan(0);
                expect(result.effectiveMissCount).toBe(0);
            });

            it("Misses and lost combo reduce performance", async () => {
                const files = await osuFiles(beatmapFiles());
                const {workingBeatmap, attributes} = await diffAttributes(files[0]);

                const perfect = new OsuPerformanceCalculator().calculate(
                    scoreInfo(workingBeatmap, attributes), attributes
                );
                const dropped = new OsuPerformanceCalculator().calculate(
                    scoreInfo(
                        workingBeatmap,
                        attributes,
                        [],
                        0.97,
                        toInt(attributes.maxCombo * 0.7),
                        3,
                        5
                    ),
                    attributes
                ) as OsuPerformanceAttributes;

                expect(dropped.pp).toBeLessThan(perfect.pp);
                expect(dropped.effectiveMissCount).toBeGreaterThanOrEqual(3);
            });

            it("Lower accuracy is worth less", async () => {
                const files = await osuFiles(beatmapFiles());
                const {workingBeatmap, attributes} = await diffAttributes(files[0]);
                const totalObjects = workingBeatmap.beatmap.hitObjects.length;
                const oks = Math.max(1, toInt(totalObjects * 0.15));
                const accuracy = (300 * (totalObjects - oks) + 100 * oks) / (300 * totalObjects);

                const highAccuracy = new OsuPerformanceCalculator().calculate(
                    scoreInfo(workingBeatmap, attributes), attributes
                ) as OsuPerformanceAttributes;

                const lowAccuracy = new OsuPerformanceCalculator().calculate(
                    scoreInfo(workingBeatmap, attributes, [], accuracy, undefined, 0, oks), attributes
                ) as OsuPerformanceAttributes;

                expect(lowAccuracy.accuracy).toBeLessThan(highAccuracy.accuracy);
                expect(lowAccuracy.pp).toBeLessThan(highAccuracy.pp);
            });

            it("Auto pilot removes aim value", async () => {
                const files = await osuFiles(beatmapFiles());

                const mods = [new OsuModAutopilot()];
                const {workingBeatmap, attributes} = await diffAttributes(files[0], mods);
                const perfAttributes = new OsuPerformanceCalculator().calculate(
                    scoreInfo(workingBeatmap, attributes, mods), attributes
                ) as OsuPerformanceAttributes;

                expect(perfAttributes.aim).toBe(0);
            });

            it("Relax removes speed and accuracy value", async () => {
                const files = await osuFiles(beatmapFiles());

                const mods = [new OsuModRelax()];
                const {workingBeatmap, attributes} = await diffAttributes(files[0], mods);
                const perfAttributes = new OsuPerformanceCalculator().calculate(
                    scoreInfo(workingBeatmap, attributes, mods), attributes
                ) as OsuPerformanceAttributes;

                expect(perfAttributes.speed).toBe(0);
                expect(perfAttributes.accuracy).toBe(0);
            });

            it("Performance stays finite on every beatmap", async () => {
                const files = await osuFiles(beatmapFiles());

                for (const path of files) {
                    const {workingBeatmap, attributes} = await diffAttributes(path);
                    const perfAttributes = new OsuPerformanceCalculator().calculate(
                        scoreInfo(workingBeatmap, attributes), attributes
                    );

                    expect(Number.isFinite(perfAttributes.pp)).toBeTruthy();
                    expect(perfAttributes.pp).toBeGreaterThan(0);
                }
            });
        });
    });

    describe("Objects", () => {
        describe("OsuHitObject", () => {
            function hitCircle({circleSize = 5, approachRate = 5} = {}): HitCircle {
                const difficulty = new BeatmapDifficulty();
                difficulty.circleSize = circleSize;
                difficulty.approachRate = approachRate;

                const circle = new HitCircle();
                circle.applyDefaults(new ControlPointInfo(), difficulty);

                return circle;
            }

            it("Circle size five gives the known radius", () => {
                expect(hitCircle().radius).toEqual(approximate(32, {abs: 0.05}));
            });

            it("Larger circle size means smaller circles", () => {
                expect(hitCircle({circleSize: 7}).radius).toBeLessThan(hitCircle({circleSize: 3}).radius);
            });

            it("Approach rate preempt values", () => {
                expect(hitCircle().timePreempt).toEqual(approximate(1200));
                expect(hitCircle({approachRate: 7}).timePreempt).toEqual(approximate(900));
                expect(hitCircle({approachRate: 10}).timePreempt).toEqual(approximate(450));
                expect(hitCircle({approachRate: 0}).timePreempt).toEqual(approximate(1800));
            });

            it("Fade in shrinks with preempt", () => {
                expect(hitCircle().timeFadeIn).toEqual(approximate(400));
                expect(hitCircle({approachRate: 11}).timeFadeIn).toEqual(approximate(400 * (300 / 450)));
            });

            it("Stack offset shifts the position", () => {
                const circle = hitCircle();
                circle.stackHeight = 2;

                expect(circle.stackedPosition.x).toBeLessThan(circle.position.x);
                expect(circle.stackedPosition.y).toBeLessThan(circle.position.y);
            });
        });

        describe("OsuQuirks", () => {
            class HitObjectWithSliderVelocity implements HasSliderVelocity {
                public readonly sliderVelocityMultiplier = 0.7500000000000019;
            }

            const header = [
                "osu file format v14",
                "[General]\nMode: 0\nStackLeniency: 0.7",
                "[Difficulty]",
                "CircleSize:4\nApproachRate:9\nOverallDifficulty:8\nSliderMultiplier:1.6\nSliderTickRate:2",
                "[TimingPoints]\n0,333,4,2,0,60,1,0"
            ].join("\n");

            function beatmap(hitObjects: string): Beatmap {
                const decoded = BeatmapDecoder.fromText([
                    header,
                    "[HitObjects]",
                    hitObjects
                ].join("\n"));
                return new WorkingBeatmap(decoded).getPlayableBeatmap();
            }

            it("Stack height reaches nested objects", () => {
                const playableBeatmap = beatmap("0,0,1000,2,0,L|200:0,1,160");

                const slider = playableBeatmap.hitObjects[0] as Slider;
                expect(slider).toBeInstanceOf(Slider);
                expect(slider.nestedHitObjects.length).toBeGreaterThan(0);

                slider.stackHeight = 3;
                for (const nested of slider.nestedHitObjects.filter(n => n instanceof OsuHitObject))
                    expect(nested.stackHeight).toBe(3);
            });

            it("Preempt time is a whole number", () => {
                const difficulty = new BeatmapDifficulty();
                difficulty.approachRate = 9.3;

                const circle = new HitCircle();
                circle.applyDefaults(new ControlPointInfo(), difficulty);

                // On parsecore (Python), the time preempt is truncated.
                // But on JavaScript does not exist a floating-point number like "554.0"
                expect(circle.timePreempt).toBe(554);
            });

            it("Difficulty values are clamped after parsing", () => {
                const beatmap = BeatmapDecoder.fromText([
                    "osu file format v14",
                    "[General]\nMode: 0",
                    "[Difficulty]",
                    "HPDrainRate:20\nCircleSize:-5\nOverallDifficulty:20\nApproachRate:-3\nSliderMultiplier:9\nSliderTickRate:0.1",
                    "[HitObjects]"
                ].join("\n"));

                const difficulty = beatmap.beatmapInfo.difficulty;

                expect(difficulty.drainRate).toBe(10);
                expect(difficulty.circleSize).toBe(0);
                expect(difficulty.overallDifficulty).toBe(10);
                expect(difficulty.approachRate).toBe(0);
                expect(difficulty.sliderMultiplier).toEqual(3.6);
                expect(difficulty.sliderTickRate).toEqual(0.5);
            });

            it("First object after a break starts a new combo", () => {
                const beatmap = BeatmapDecoder.fromText([
                    "osu file format v14",
                    "[General]\nMode: 0",
                    "[Events]\n2,2000,4000",
                    "[HitObjects]",
                    "100,100,1000,1,0\n200,100,5000,1,0"
                ].join("\n"));

                const osuObject = beatmap.hitObjects[1] as ConvertCircle;
                expect(osuObject.newCombo).toBeTruthy();
            });

            it("Slider velocity uses a precision adjusted beat length", () => {
                const timingPoint = new TimingControlPoint();
                timingPoint.beatLength = 346.820809248555;

                const adjusted = RulesetExtensions.getPrecisionAdjustedBeatLength(
                    new HitObjectWithSliderVelocity(), timingPoint, "osu"
                );
                const naive = timingPoint.beatLength * (4 / 3);

                expect(adjusted).not.toBe(naive);
                expect(adjusted).toEqual(approximate(naive, {rel: 1e-6}));
            });

            it("Slider duration is derived by subtraction", () => {
                const playableBeatmap = beatmap("0,0,100000,2,0,L|200:0,1,173");

                const slider = playableBeatmap.hitObjects[0] as Slider;
                expect(slider).toBeInstanceOf(Slider);
                expect(slider.duration).toEqual(slider.endTime - slider.startTime);
                expect(slider.duration).not.toBe(slider.path.distance / slider.velocity);
            });

            it("Unknown ruleset is rejected for beat length", () => {
                expect(() =>
                    RulesetExtensions.getPrecisionAdjustedBeatLength(
                        new HitObjectWithSliderVelocity(), new TimingControlPoint(), "unknown ruleset"
                    )
                ).toThrow(Error);
            });

            it("Old stacking uses the far end of a slider", () => {
                const oldBeatmap = BeatmapDecoder.fromText([
                    "osu file format v5",
                    "[General]\nMode: 0\nStackLeniency: 0.7",
                    "[Difficulty]",
                    "CircleSize:4\nApproachRate:9\nOverallDifficulty:8\nSliderMultiplier:1.6\nSliderTickRate:2",
                    "[TimingPoints]\n0,300,4,2,0,60,1,0",
                    "[HitObjects]",
                    "192,288,1000,2,0,B|344:288,2,140",
                    "332,288,1700,1,0"
                ].join("\n"));

                expect(oldBeatmap.version).toBe(5);

                const playableBeatmap = new WorkingBeatmap(oldBeatmap).getPlayableBeatmap();
                const circle = playableBeatmap.hitObjects[1] as HitCircle;

                expect(circle.stackHeight).toBe(-1);
                expect(circle.stackedPosition.x).toBeGreaterThan(circle.position.x);
                expect(circle.stackedPosition.y).toBeGreaterThan(circle.position.y);
            });

            it("Spinner and its ticks are not judged on timing", () => {
                const playableBeatmap = beatmap("256,192,1000,12,0,4000");
                const spinner = playableBeatmap.hitObjects[0] as Spinner;

                expect(spinner.hitWindows).toEqual(HitWindows.empty());
                expect(spinner.nestedHitObjects.length).toBeGreaterThan(0);
                expect(
                    spinner.nestedHitObjects
                        .filter(n => n instanceof OsuHitObject)
                        .every(n => n.hitWindows === HitWindows.empty())
                ).toBeTruthy();
            });
        });
    });
});