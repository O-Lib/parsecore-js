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
import type {Beatmap, Mod} from "../src";
import {
    BeatmapDecoder, BeatmapDifficulty,
    OsuModDoubleTime,
    OsuModEasy,
    OsuModHalfTime,
    OsuModHardRock,
    OsuModHidden,
    WorkingBeatmap
} from "../src";
import {GeometricSeries} from "../src/Ruleset/Difficulty/Aggregation.ts";
import {DifficultyHitObject} from "../src/Ruleset/Difficulty/DifficultyHitObject";
import {StrainDecaySkill} from "../src/Ruleset/Difficulty/Skills/StrainDecaySkill";
import type {ConvertSlider} from "../src/Ruleset/Objects/ConvertHitObject";
import {HitObject} from "../src/Ruleset/Objects/HitObject";
import {PathControlPoint} from "../src/Ruleset/Objects/Slider/PathControlPoint";
import {PathType} from "../src/Ruleset/Objects/Slider/PathType";
import {SliderPath} from "../src/Ruleset/Objects/Slider/SliderPath";
import {affectsAccuracy, breaksCombo, HitResult, increaseCombo, isBonus, isHit} from "../src/Ruleset/Score/HitResult";
import {DefaultHitWindows} from "../src/Ruleset/Score/HitWindows";
import {HitCircle, OsuHitObject} from "../src/RulesetOsu/Objects/OsuHitObject";
import {Slider} from "../src/RulesetOsu/Objects/Slider";
import {toF32} from "../src/Utils/ConvertNumber";
import {
    BPMToMilliseconds,
    erf,
    erfInv,
    logistic,
    millisecondsToBPM,
    norm,
    pow,
    reverseLerp,
    smoothstep
} from "../src/Utils/DiffUtils";
import {ModUtils} from "../src/Utils/ModUtils";
import {Vector2} from "../src/Utils/Vector2";
import {approximate} from "./TestUtils";

describe("Ruleset", () => {
    describe("Difficulty", () => {
        describe("DiffUtils", () => {
            it("Erf inv round trips", () => {
                for (const value of [-0.9, -0.5, -0.1, 0, 0.1, 0.5, 0.9, 0.999])
                    expect(erf(erfInv(value))).toEqual(approximate(value, {abs: 2e-3}));
            });

            it("Erf reproduces osu's approximation", () => {
                expect(erf(0)).toBe(0);
                expect(erf(1)).toEqual(0.8427006897475899);

                const exactAtOne = 0.8427007929497149;

                expect(erf(1)).not.toEqual(exactAtOne);
                expect(Math.abs(erf(1) - exactAtOne)).toBeLessThan(1.5e-7);
            });

            it("Erf inv reproduces osu's approximation", () => {
                expect(erfInv(0)).toBe(0);
                expect(erfInv(-1)).toBe(-Infinity);
                expect(erfInv(1)).toBe(Infinity);
                expect(erfInv(-0.9)).toEqual(-erfInv(0.9));

                const exactAtHalf = 0.4769362762044699;
                expect(Math.abs(erfInv(0.5) - exactAtHalf)).toBeLessThan(5e-4);
            });

            it("Logistic is bounded and centred", () => {
                expect(logistic(0, 0, 1, 2)).toEqual(approximate(1));

                expect(logistic(-10, 0, 1)).toBeGreaterThan(0);
                expect(logistic(-10, 0, 1)).toBeLessThan(0.001);

                expect(logistic(10, 0, 1)).toBeGreaterThan(0.999);
                expect(logistic(10, 0, 1)).toBeLessThan(1);
            });

            it("Smoothstep clamps outside range", () => {
                expect(smoothstep(-1, 0, 10)).toBe(0);
                expect(smoothstep(11, 0, 10)).toBe(1);
                expect(smoothstep(5, 0, 10)).toEqual(approximate(0.5));
            });

            it("Reverse lerp clamps", () => {
                expect(reverseLerp(5, 0, 10)).toEqual(approximate(0.5));
                expect(reverseLerp(-5, 0, 10)).toBe(0);
                expect(reverseLerp(15, 0, 10)).toBe(1);
            });

            it("Norm matches pythagoras", () => {
                expect(norm(2, 3, 4)).toEqual(approximate(5));
            });

            it("BPM conversions round trip", () => {
                expect(millisecondsToBPM(BPMToMilliseconds(180))).toEqual(approximate(180));
            });

            it("Whole number powers are multiplied out", () => {
                const x = 2.037467453190547;

                expect(pow(x, 0)).toBe(1);
                expect(pow(x, 1)).toEqual(x);
                expect(pow(x, 2)).toEqual(x * x);
                expect(pow(x, 3)).toEqual(x * x * x);
                expect(pow(x, 4)).toEqual(x * x * x * x);
                //In JavaScript, the number 5.0 is automatically converted to integer (5)
                expect(pow(x, 5)).toEqual(x * x * x * x * x);

                expect(pow(x, 5.1)).toEqual(x ** 5.1);
            });

            it("Powers above five fall back to pow", () => {
                const x = 1.37;

                expect(pow(x, 6)).toEqual(x ** 6);
                expect(pow(x, 16)).toEqual(x ** 16);
            });
        });

        describe("Skills", () => {
            class ConstantStrainSkill extends StrainDecaySkill {
                public override skillMultiplier = 1;
                public override strainDecayBase = 0.3;

                constructor(mods: Mod[] = []) {
                    super(mods);
                }

                public override get difficultyValue(): number {
                    return GeometricSeries.reduce(this.getCurrentStrainPeaks());
                }

                protected override strainValueOf(_current: DifficultyHitObject): number {
                    return 1;
                }
            }

            function makeObjects(times: number[], clockRate = 1): DifficultyHitObject[] {
                const objects: DifficultyHitObject[] = [];
                const hitObjects: HitObject[] = [];

                for (const t of times) {
                    const hitObject = new HitObject();
                    hitObject.startTime = t;

                    hitObjects.push(hitObject);
                }

                for (let i = 1; i < hitObjects.length; i++) {
                    objects.push(new DifficultyHitObject(
                        hitObjects[i],
                        hitObjects[i - 1],
                        clockRate,
                        objects,
                        i - 1
                    ));
                }

                return objects;
            }

            it("DifficultyHitObject navigation", () => {
                const objects = makeObjects([0, 100, 200, 300]);

                expect(objects[1].previous()).toStrictEqual(objects[0]);
                expect(objects[1].next()).toStrictEqual(objects[2]);
                expect(objects[0].previous()).toBeUndefined();
                expect(objects.at(-1)!.next()).toBeUndefined();
            });

            it("Clock rate scales times", () => {
                const normal = makeObjects([0, 100]);
                const fast = makeObjects([0, 100], 1.5);

                expect(normal[0].deltaTime).toEqual(approximate(100));
                expect(fast[0].deltaTime).toEqual(approximate(100 / 1.5));
            });

            it("Denser rhythm is harder over the same span", () => {
                const times: number[] = [];
                const span = 4000;
                for (let i = 0; i < span; i += 100) {
                    times.push(i);
                }

                const dense = new ConstantStrainSkill();
                for (const hitObject of makeObjects(times)) {
                    dense.process(hitObject);
                }

                times.length = 0;
                for (let i = 0; i < span; i += 500)
                    times.push(i);

                const sparse = new ConstantStrainSkill();
                for (const hitObject of makeObjects(times))
                    sparse.process(hitObject);

                expect(dense.difficultyValue).toBeGreaterThan(sparse.difficultyValue);
            });

            it("Difficulty is summed over sections", () => {
                const times: number[] = [];
                for (let i = 0; i < 2000; i += 100)
                    times.push(i);

                const short = new ConstantStrainSkill();
                for (const hitObject of makeObjects(times))
                    short.process(hitObject);

                times.length = 0;
                for (let i = 0; i < 8000; i += 100)
                    times.push(i);

                const long = new ConstantStrainSkill();
                for (const hitObject of makeObjects(times))
                    long.process(hitObject);

                expect(long.difficultyValue).toBeGreaterThan(short.difficultyValue);
            });

            it("No objects gives no difficulty", () => {
                expect(new ConstantStrainSkill().difficultyValue).toBe(0);
            });
        });
    });

    describe("Mods", () => {
        function playableBeatmap(): Beatmap {
            const beatmap = BeatmapDecoder.fromText(
                [
                    "osu file format v14",
                    "[General]\nMode: 0",
                    "[Difficulty]\nCircleSize:4\nApproachRate:9\nOverallDifficulty:8\nSliderMultiplier:1.6\nSliderTickRate:2",
                    "[TimingPoints]\n0,300,4,2,0,60,1,0",
                    "[HitObjects]\n100,100,1000,1,0\n100,100,2000,2,0,L|300:100,1,160"
                ].join("\n")
            );
            return new WorkingBeatmap(beatmap).getPlayableBeatmap();
        }

        it("Rate mods change the clock rate", () => {
            expect(ModUtils.calculateRateWithMods([])).toEqual(approximate(1));
            expect(ModUtils.calculateRateWithMods([new OsuModDoubleTime()])).toEqual(approximate(1.5));
            expect(ModUtils.calculateRateWithMods([new OsuModHalfTime()])).toEqual(approximate(0.75));
        });

        it("Osu hard rock raises difficulty and caps at ten", () => {
            const difficulty = new BeatmapDifficulty();
            new OsuModHardRock().applyToDifficulty(difficulty);

            expect(difficulty.drainRate).toEqual(approximate(7));
            expect(difficulty.circleSize).toEqual(approximate(6.5));
            expect(difficulty.overallDifficulty).toEqual(approximate(7));
            expect(difficulty.approachRate).toEqual(approximate(7));

            const maxedDifficulty = new BeatmapDifficulty();
            maxedDifficulty.drainRate = 9;
            maxedDifficulty.circleSize = 9;
            maxedDifficulty.overallDifficulty = 9;
            maxedDifficulty.approachRate = 9;

            new OsuModHardRock().applyToDifficulty(maxedDifficulty);

            expect(maxedDifficulty.drainRate).toBe(10);
            expect(maxedDifficulty.circleSize).toBe(10);
            expect(maxedDifficulty.overallDifficulty).toBe(10);
            expect(maxedDifficulty.approachRate).toBe(10);
        });

        it("Osu hard rock mirrors the playfield", () => {
            const circle = new HitCircle();
            circle.startTime = 1000;
            circle.position = new Vector2(120, 100);

            new OsuModHardRock().applyToHitObject(circle);

            expect(circle.position).toEqual(new Vector2(120, 284));
        });

        it("Osu hard rock mirrors a slider and its nested objects", () => {
            const beatmap = BeatmapDecoder.fromText(
                [
                    "osu file format v14",
                    "[General]\nMode: 0",
                    "[Difficulty]\nCircleSize:4\nApproachRate:9\nOverallDifficulty:8\nSliderMultiplier:1.6\nSliderTickRate:2",
                    "[TimingPoints]\n0,300,4,2,0,60,1,0",
                    "[HitObjects]\n100,100,1000,2,0,L|100:260,1,160"
                ].join("\n")
            );
            const playableBeatmap = new WorkingBeatmap(beatmap).getPlayableBeatmap();
            const slider = playableBeatmap.hitObjects[0] as Slider;
            const lengthBefore = slider.path.distance;
            const nestedBefore = slider.nestedHitObjects
                .filter(n => n instanceof OsuHitObject)
                .map(n => n.position);

            expect(nestedBefore.length, "expected the slider to place ticks.").toBeGreaterThan(2);

            new OsuModHardRock().applyToHitObject(slider);
            expect(slider.position).toEqual(new Vector2(100, 284));
            expect(slider.path.distance).toEqual(approximate(lengthBefore));

            for (let i = 0; i < nestedBefore.length; i++) {
                const before = nestedBefore[i];
                const nested = slider.nestedHitObjects[i] as OsuHitObject;

                expect(nested.position).not.toEqual(before);
                expect(nested.position.y).toEqual(approximate(384 - before.y));
            }
        });

        it("Osu easy halves the accuracy window too", () => {
            const difficulty = new BeatmapDifficulty();
            difficulty.drainRate = 6;
            difficulty.circleSize = 6;
            difficulty.overallDifficulty = 6;
            difficulty.approachRate = 6;

            new OsuModEasy().applyToDifficulty(difficulty);

            expect(difficulty.drainRate).toEqual(approximate(3));
            expect(difficulty.circleSize).toEqual(approximate(3));
            expect(difficulty.overallDifficulty).toEqual(approximate(3));
            expect(difficulty.approachRate).toEqual(approximate(3));
        });

        it("Hard rock ratios are single precision", () => {
            const difficulty = new BeatmapDifficulty();
            difficulty.circleSize = 7;

            new OsuModHardRock().applyToDifficulty(difficulty);

            expect(difficulty.circleSize).toEqual(9.09999942779541);
            expect(difficulty.circleSize).not.toEqual(toF32(9.1));
        });

        it("Hidden shortens the fade in", () => {
            const beatmap = playableBeatmap();
            const hitObjects = beatmap.hitObjects;
            const before = hitObjects
                .filter(h => h instanceof OsuHitObject)
                .map(h => h.timeFadeIn);

            new OsuModHidden().applyToBeatmap(beatmap);

            const circle = hitObjects.find(h => h instanceof HitCircle)!;
            expect(circle).toBeDefined();
            expect(circle.timeFadeIn).toEqual(circle.timePreempt * 0.4);
            expect(circle.timeFadeIn).not.toEqual(before[hitObjects.indexOf(circle)]);

            const slider = hitObjects.find(h => h instanceof Slider)!;
            expect(slider).toBeDefined();
            expect(slider.timeFadeIn).toEqual(before[hitObjects.indexOf(slider)]);

            const nestedSlider = slider.nestedHitObjects.filter(n => n instanceof OsuHitObject);
            expect(nestedSlider.length).toBeGreaterThan(0);

            for (const nested of nestedSlider)
                expect(nested.timeFadeIn).toEqual(nested.timePreempt * 0.4);
        });

        it("Mods compare by type", () => {
            expect(new OsuModDoubleTime().equals(new OsuModDoubleTime())).toBeTruthy();
            expect(new OsuModDoubleTime().equals(new OsuModHalfTime())).toBeFalsy();

            const mods = [new OsuModDoubleTime(), new OsuModDoubleTime(), new OsuModHalfTime()];
            const uniqueTypes = new Set(mods.map(m => m.constructor));
            expect(uniqueTypes.size).toBe(2);

            const fast = new OsuModDoubleTime();
            fast.speedChange = 1.75;

            expect(new OsuModDoubleTime().equals(fast)).toBeFalsy();
        });
    });

    describe("Objects", () => {
        describe("SliderPath", () => {
            function path(expected?: number): SliderPath {
                return new SliderPath(
                    [
                        new PathControlPoint(Vector2.zero, PathType.linear),
                        new PathControlPoint(new Vector2(100, 0), PathType.linear),
                        new PathControlPoint(new Vector2(100, 0))
                    ],
                    expected
                );
            }

            function hitSlider(hitObjectLine: string, version = 14): ConvertSlider {
                const beatmap = BeatmapDecoder.fromText(
                    [
                        `osu file format v${version}`,
                        "[General]\nMode: 0",
                        "[Difficulty]\nSliderMultiplier:1.4\nSliderTickRate:1",
                        "[TimingPoints]\n0,500,4,2,0,60,1,0",
                        `[HitObjects]\n${hitObjectLine}`
                    ].join("\n")
                );
                return beatmap.hitObjects[0] as ConvertSlider;
            }

            it("Linear path length", () => {
                const path = new SliderPath(
                    [new PathControlPoint(Vector2.zero, PathType.linear),
                        new PathControlPoint(new Vector2(100, 0))]
                );

                expect(path.distance).toEqual(approximate(100));
            });

            it("Position at midpoint", () => {
                const path = new SliderPath(
                    [new PathControlPoint(Vector2.zero, PathType.linear),
                        new PathControlPoint(new Vector2(100, 0))]
                );

                expect(path.positionAt(0.5).x).toEqual(approximate(50));
                expect(path.positionAt(0.5).y).toEqual(approximate(0));
            });

            it("Perfect curve approximates semicircle", () => {
                const path = new SliderPath(
                    [new PathControlPoint(Vector2.zero, PathType.perfect_curve),
                        new PathControlPoint(new Vector2(50, 50)),
                        new PathControlPoint(new Vector2(100, 0))]
                );

                expect(path.distance).toEqual(approximate(Math.PI * 50, {rel: 1e-3}));
            });

            it("Expected distance shortens path", () => {
                const path = new SliderPath(
                    [new PathControlPoint(Vector2.zero, PathType.linear),
                        new PathControlPoint(new Vector2(100, 0))],
                    50
                );

                expect(path.distance).toEqual(approximate(50));
                expect(path.positionAt(1).x).toEqual(approximate(50));
            });

            it("Bezier is shorter than control polygon", () => {
                const path = new SliderPath(
                    [new PathControlPoint(Vector2.zero, PathType.bezier),
                        new PathControlPoint(new Vector2(50, 100)),
                        new PathControlPoint(new Vector2(100, 0))]
                );
                const polygon = Math.hypot(50, 100) * 2;

                expect(path.distance).toBeGreaterThan(0);
                expect(path.distance).toBeLessThan(polygon);
            });

            it("Empty path has no length", () => {
                expect(new SliderPath().distance).toBe(0);
            });

            it("Path ending on a repeat is never extended", () => {
                expect(path(180).distance).toEqual(approximate(100));
                expect(path(40).distance).toEqual(approximate(40));
            });

            it("Repeated control point starts a new segment", () => {
                const slider = hitSlider("0,0,1000,2,0,B|100:0|100:0|200:0,1,200");
                const types = slider.path.controlPoints.map(cp => cp.type);

                expect(types[0]).toBeDefined();
                expect(
                    types.filter(t => t !== undefined).length, `${types}`
                ).toBe(2);
            });

            it("Single segment has one typed control point", () => {
                const slider = hitSlider("0,0,1000,2,0,B|100:0|200:100,1,200");
                const types = slider.path.controlPoints.map(cp => cp.type);

                expect(types.filter(t => t !== undefined).length).toBe(1);
            });

            it("Legacy formats truncate path coordinates", () => {
                const legacySlider = hitSlider("0,0,100,2,0,B|100.7:50.9,1,100");

                expect(legacySlider.path.controlPoints[1].position.x).toEqual(approximate(100));
                expect(legacySlider.path.controlPoints[1].position.y).toEqual(approximate(50));
            });

            it("Slider length keeps full precision", () => {
                const slider = hitSlider("188,76,8182,2,0,P|336:72,1,144.000005493164");

                expect(slider.path.expectedDistance).toEqual(approximate(144.000005493164, {abs: 1e-12}));
                expect(slider.path.distance).toEqual(approximate(144.000005493164, {abs: 1e-9}));
            });

            it("Early format shifts every time by 24ms", () => {
                const early = BeatmapDecoder.fromText(
                    [
                        "osu file format v4",
                        "[General]\nMode: 0",
                        "[HitObjects]\n256,192,1000,1,0"
                    ].join("\n")
                );
                const modern = BeatmapDecoder.fromText(
                    [
                        "osu file format v5",
                        "[General]\nMode: 0",
                        "[HitObjects]\n256,192,1000,1,0"
                    ].join("\n")
                );

                expect(early.hitObjects[0].startTime).toBe(1024);
                expect(modern.hitObjects[0].startTime).toBe(1000);
            });
        });
    });

    describe("HitWindows", () => {
        it("Windows narrow as difficulty rises", () => {
            const easy = new DefaultHitWindows();
            easy.setDifficulty(0);

            const hard = new DefaultHitWindows();
            hard.setDifficulty(10);

            expect(hard.windowFor(HitResult.Great)).toBeLessThan(easy.windowFor(HitResult.Great));
        });

        it("Window at od5 is the average", () => {
            const windows = new DefaultHitWindows();
            windows.setDifficulty(5);

            return expect(windows.windowFor(HitResult.Great)).toEqual(approximate(49));
        });

        it("Result for offset", () => {
            const windows = new DefaultHitWindows();
            windows.setDifficulty(5);

            expect(windows.resultFor(0)).toBe(HitResult.Perfect);
            expect(windows.resultFor(60)).toBe(HitResult.Good);
            expect(windows.resultFor(1000)).toBe(HitResult.None);
        });

        it("Disallowed results are skipped", () => {
            const windows = new DefaultHitWindows();
            windows.setDifficulty(5);

            expect(windows.windowFor(HitResult.LargeTickHit)).toBe(0);
            expect(windows.windowFor(HitResult.SliderTailHit)).toBe(0);
        });

        it("Hit result predicates", () => {
            expect(isHit(HitResult.Great)).toBeTruthy();
            expect(isHit(HitResult.Miss)).toBeFalsy();
            expect(breaksCombo(HitResult.Miss)).toBeTruthy();
            expect(breaksCombo(HitResult.LargeTickMiss)).toBeTruthy();
            expect(breaksCombo(HitResult.SmallTickMiss)).toBeFalsy();
            expect(affectsAccuracy(HitResult.Great)).toBeTruthy();
            expect(affectsAccuracy(HitResult.LargeBonus)).toBeFalsy();
            expect(isBonus(HitResult.SmallBonus)).toBeTruthy();
            expect(increaseCombo(HitResult.Great)).toBeTruthy();
            expect(increaseCombo(HitResult.Miss)).toBeFalsy();
        });
    });
});