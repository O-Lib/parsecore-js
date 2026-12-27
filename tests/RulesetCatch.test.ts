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
import type {
    Beatmap,
    CatchDifficultyAttributes,
    CatchPerformanceAttributes
} from "../src";
import {
    BeatmapDecoder, BeatmapDifficulty,
    CatchDifficultyCalculator,
    CatchModDoubleTime,
    CatchModEasy,
    CatchModHalfTime,
    CatchModHardRock,
    CatchPerformanceCalculator, HitResult,
    type Mod,
    ScoreInfo,
    WorkingBeatmap
} from "../src";
import {spanCount} from "../src/Interfaces/HitObjects/HasRepeats";
import type {DifficultyHitObject} from "../src/Ruleset/Difficulty/DifficultyHitObject";
import {CatchBeatmap} from "../src/RulesetCatch/Beatmaps";
import {Catch} from "../src/RulesetCatch/Catch";
import {MovementEvaluator} from "../src/RulesetCatch/Difficulty/Evaluators/MovementEvaluator";
import {CatchDifficultyHitObject} from "../src/RulesetCatch/Difficulty/Preprocessing/CatchDifficultyHitObject.ts";
import {Flow} from "../src/RulesetCatch/Difficulty/Preprocessing/Flow.ts";
import {Banana, BananaShower} from "../src/RulesetCatch/Objects/BananaShower";
import {CatchHitObject} from "../src/RulesetCatch/Objects/CatchHitObject";
import {Droplet, TinyDroplet} from "../src/RulesetCatch/Objects/Droplet";
import {JuiceStream} from "../src/RulesetCatch/Objects/JuiceStream";
import {Fruit} from "../src/RulesetCatch/Objects/PalpableCatchHitObject";
import {sum} from "../src/Utils/Array";
import {toF32, toInt} from "../src/Utils/ConvertNumber";
import {ModUtils} from "../src/Utils/ModUtils";
import {approximate, beatmapFiles} from "./TestUtils";

describe("Ruleset - osu!catch", () => {
    const header = (circleSize: number) =>
        [
            "osu file format v14",
            "[General]\nMode: 2",
            "[Difficulty]",
            `CircleSize:${circleSize}\nApproachRate:9\nOverallDifficulty:7\nSliderMultiplier:1\nSliderTickRate:1`,
            "[TimingPoints]\n0,500,4,2,0,60,1,0",
            "[HitObjects]"
        ].join("\n");

    function convert(objects: string, circleSize = 4, mods: Mod[] = []): {
        workingBeatmap: WorkingBeatmap,
        playableBeatmap: Beatmap
    } {
        const decoded = BeatmapDecoder.fromText([
            header(circleSize), objects
        ].join("\n"));

        const workingBeatmap = new WorkingBeatmap(decoded);

        return {workingBeatmap, playableBeatmap: workingBeatmap.getPlayableBeatmap(mods)};
    }

    function fruitsAt(gap = 500, ...positions: number[]): string {
        return Array.from({length: positions.length}, (_, i) =>
            `${toInt(positions[i])},192,${1000 + toInt(i * gap)},1,0`
        ).join("\n");
    }

    describe("Beatmaps", () => {
        describe("CatchBeatmapProcessor", () => {
            function _fruit(beatmap: Beatmap): Fruit[] {
                return CatchBeatmap.getPalpableObjects(beatmap.hitObjects)
                    .filter(h => h instanceof Fruit);
            }

            it("A reachable fruit is not a hyper dash", () => {
                const {playableBeatmap} = convert(fruitsAt(undefined, 200, 240));
                expect(_fruit(playableBeatmap).map(f => f.hyperDash)).toEqual([false, false]);
            });

            it("An unreachable fruit become a hyper dash", () => {
                const {playableBeatmap} = convert(fruitsAt(100, 0, Catch.width));
                expect(_fruit(playableBeatmap)[0].hyperDash).toBeTruthy();
            });

            it("A hyper dash points at what it reaches", () => {
                const {playableBeatmap} = convert(fruitsAt(100, 0, Catch.width));
                const fruit = _fruit(playableBeatmap);

                expect(fruit[0].hyperDashTarget).toEqual(fruit[1]);
                expect(fruit[0].distanceToHyperDash).toBe(0);
            });

            it("A reachable fruit remembers how much room was to spare", () => {
                const {playableBeatmap} = convert(fruitsAt(undefined, 200, 260));
                const first = _fruit(playableBeatmap)[0];

                expect(first.hyperDash).toBeFalsy();
                expect(first.distanceToHyperDash).toBeGreaterThan(0);
            });

            it("The last fruit is never a hyper dash", () => {
                const {playableBeatmap} = convert(fruitsAt(100, 0, Catch.width, 0));
                expect(_fruit(playableBeatmap).at(-1)!.hyperDash).toBeFalsy();
            });

            it("A narrower plate turns dashes into hyper dashes", () => {
                const objects = fruitsAt(150, 0, 200, 0, 200);

                const {playableBeatmap: playableBeatmap1} = convert(objects, 0);
                const {playableBeatmap: playableBeatmap2} = convert(objects, 9);

                const wide = _fruit(playableBeatmap1).filter(f => f.hyperDash).length;
                const narrow = _fruit(playableBeatmap2).filter(f => f.hyperDash).length;

                expect(wide).toBe(0);
                expect(narrow).toBe(3);
            });

            it("Bananas are scattered the same way every time", () => {
                const {playableBeatmap: firstBeatmap} = convert("256,192,1000,12,0,3000");
                const {playableBeatmap: secondBeatmap} = convert("256,192,1000,12,0,3000");

                const first = CatchBeatmap.getPalpableObjects(firstBeatmap.hitObjects)
                    .filter(h => h instanceof Banana)
                    .map(b => b.effectiveX);

                const second = CatchBeatmap.getPalpableObjects(secondBeatmap.hitObjects)
                    .filter(h => h instanceof Banana)
                    .map(b => b.effectiveX);

                expect(first.length).toBeGreaterThan(0);
                expect(first).toEqual(second);
                expect(first.every(v => v >= 0 && v <= Catch.width)).toBeTruthy();
            });

            it("Hard rock moves the fruit", () => {
                const objects = fruitsAt(200, 100, 100, 140, 180);
                const {playableBeatmap} = convert(objects);
                const {playableBeatmap: other} = convert(objects, undefined, [new CatchModHardRock()]);

                const plain = _fruit(playableBeatmap).map(f => f.effectiveX);
                const hard = _fruit(other).map(f => f.effectiveX);

                expect(plain).not.toEqual(hard);
                expect(hard.every(v => v >= 0 && v <= Catch.width)).toBeTruthy();
            });

            it("Hard rock leaves a distant fruit alone", () => {
                const objects = fruitsAt(2000, 100, 160);
                const {playableBeatmap} = convert(objects);
                const {playableBeatmap: other} = convert(objects, undefined, [new CatchModHardRock()]);

                const plain = _fruit(playableBeatmap).map(f => f.effectiveX);
                const hard = _fruit(other).map(f => f.effectiveX);

                expect(plain).toEqual(hard);
            });

            it("A banana shower starts a new combo after it", () => {
                const {playableBeatmap} = convert([
                    "100,192,1000,1,0",
                    "256,192,1500,12,0,2500",
                    "100,192,3000,1,0"
                ].join("\n"));

                const after = playableBeatmap.hitObjects.filter(h => h instanceof Fruit).at(-1)!;

                expect(after.newCombo).toBeTruthy();
            });

            it("Every object knows where it sits in the beatmap", () => {
                const {playableBeatmap} = convert([
                    fruitsAt(undefined, 100, 200),
                    "0,192,2500,2,0,L|100:192,1,100"
                ].join("\n"));

                const stream = playableBeatmap.hitObjects[2] as JuiceStream;

                expect(
                    playableBeatmap.hitObjects
                        .filter(h => h instanceof CatchHitObject)
                        .map(h => h.indexInBeatmap)
                ).toEqual([0, 1, 2]);

                const nested = stream.nestedHitObjects.filter(n => n instanceof CatchHitObject);
                expect(nested.length).toBeGreaterThan(0);
                expect(nested.every(n => n.indexInBeatmap === 2)).toBeTruthy();
            });
        });
    });

    describe("Difficulty", () => {
        describe("CatchCalculators", () => {
            const MODS: Record<string, new () => Mod> = {
                DT: CatchModDoubleTime,
                HT: CatchModHalfTime,
                EZ: CatchModEasy,
                HR: CatchModHardRock
            };

            const golden = [
                {
                    name: "IOSYS - Taihen na Mono no Shoushitsu (DJPop) [Kana's CTB].osu",
                    mods: "",
                    starRating: 4.233326357893972,
                    maxCombo: 1009,
                    counts: {fruits: 1008, droplets: 1, tinyDroplets: 138, bananas: 98},
                    hyperdashes: 60,
                    pp: 206.8778952466948,
                },
                {
                    name: "IOSYS - Taihen na Mono no Shoushitsu (DJPop) [Kana's CTB].osu",
                    mods: "DT",
                    starRating: 5.552479668514169,
                    maxCombo: 1009,
                    counts: {fruits: 1008, droplets: 1, tinyDroplets: 138, bananas: 98},
                    hyperdashes: 60,
                    pp: 390.2425234262147
                },
                {
                    name: "IOSYS - Taihen na Mono no Shoushitsu (DJPop) [Kana's CTB].osu",
                    mods: "HR",
                    starRating: 5.43534486071942,
                    maxCombo: 1009,
                    counts: {fruits: 1008, droplets: 1, tinyDroplets: 138, bananas: 98},
                    hyperdashes: 68,
                    pp: 384.8034299309055
                },
                {
                    name: "Kenji Ninuma - DISCOPRINCE (peppy) [Normal].osu",
                    mods: "",
                    starRating: 1.2361923823108467,
                    maxCombo: 310,
                    counts: {fruits: 235, droplets: 75, tinyDroplets: 360, bananas: 116},
                    hyperdashes: 0,
                    pp: 16.300492303068502
                },
                {
                    name: "Marika - Knowing short ver. (Konei) [Rain].osu",
                    mods: "",
                    starRating: 3.6720195266304225,
                    maxCombo: 407,
                    counts: {fruits: 403, droplets: 4, tinyDroplets: 120, bananas: 33},
                    hyperdashes: 25,
                    pp: 153.40999399802712
                },
                {
                    name: "Marika - Knowing short ver. (Konei) [Rain].osu",
                    mods: "EZ",
                    starRating: 3.8647224002405522,
                    maxCombo: 407,
                    counts: {fruits: 403, droplets: 4, tinyDroplets: 120, bananas: 33},
                    hyperdashes: 14,
                    pp: 187.90697961748592
                },
                {
                    name: "Yuuki Aoi - PLATINUM (Short Ver.) (DJPop) [STAC's Platter].osu",
                    mods: "",
                    starRating: 3.289148254066425,
                    maxCombo: 438,
                    counts: {fruits: 391, droplets: 47, tinyDroplets: 160, bananas: 33},
                    hyperdashes: 25,
                    pp: 121.70683635222073
                },
                {
                    name: "Yuuki Aoi - PLATINUM (Short Ver.) (DJPop) [STAC's Platter].osu",
                    mods: "HT",
                    starRating: 2.709958323469192,
                    maxCombo: 438,
                    counts: {fruits: 391, droplets: 47, tinyDroplets: 160, bananas: 33},
                    hyperdashes: 25,
                    pp: 81.66439037348862
                }
            ];

            async function play(
                path: string, acronyms: string[]
            ): Promise<{
                gotCounts: { fruits: number, droplets: number, tinyDroplets: number, bananas: number },
                gotHyperdashes: number,
                attributes: CatchDifficultyAttributes,
                performance: CatchPerformanceAttributes
            }> {
                const mods = acronyms.map(a => {
                    if (!(a in MODS))
                        throw new Error(`Unknown mod acronym: ${a}`);
                    return new MODS[a]();
                });
                const decoded = await BeatmapDecoder.fromPath(path);
                const workingBeatmap = new WorkingBeatmap(decoded);
                const playableBeatmap = workingBeatmap.getPlayableBeatmap(
                    mods, decoded.beatmapInfo.ruleset.ID === 2 ? undefined : 2
                );
                const palpableObjects = CatchBeatmap.getPalpableObjects(playableBeatmap.hitObjects);

                const fruits = palpableObjects.filter(p => p instanceof Fruit).length;
                const droplets = palpableObjects.filter(
                    p => p instanceof Droplet && !(p instanceof TinyDroplet)
                ).length;
                const tinyDroplets = palpableObjects.filter(p => p instanceof TinyDroplet).length;
                const bananas = palpableObjects.filter(p => p instanceof Banana).length;
                const hyperdashes = palpableObjects.filter(p => p.hyperDash).length;

                const attributes = new CatchDifficultyCalculator(workingBeatmap).calculate(mods);

                const score = new ScoreInfo(
                    decoded.beatmapInfo,
                    mods,
                    attributes.maxCombo,
                    undefined,
                    undefined,
                    new Map([
                        [HitResult.Great, fruits],
                        [HitResult.LargeTickHit, droplets],
                        [HitResult.SmallTickHit, tinyDroplets]
                    ])
                );

                const performance = new CatchPerformanceCalculator().calculate(score, attributes);

                return {
                    gotCounts: {fruits, droplets, tinyDroplets, bananas},
                    gotHyperdashes: hyperdashes,
                    attributes,
                    performance
                };
            }

            it.each(
                golden.map(
                    c => ({
                        ...c,
                        id: `${c.name.split(" - ")[0]}${c.mods ? `+${c.mods}` : ""}`
                    })
                )
            )("A beatmap matches osu $id", async ({name, mods, starRating, maxCombo, counts, hyperdashes, pp}) => {
                const files = beatmapFiles();
                const path = files.find(f => basename(f) === name)!;
                const {gotCounts, gotHyperdashes, attributes, performance} = await play(
                    path, mods ? mods.split(",") : []
                );

                expect(gotCounts).toEqual(counts);
                expect(gotHyperdashes).toBe(hyperdashes);
                expect(attributes.maxCombo).toBe(maxCombo);
                expect(attributes.starRating).toEqual(approximate(starRating, {rel: 1e-12}));
                expect(performance.pp).toEqual(approximate(pp, {rel: 1e-12}));
            });

            it("An empty beatmap rates at zero", () => {
                const {workingBeatmap} = convert("");
                const attributes = new CatchDifficultyCalculator(workingBeatmap).calculate();

                expect(attributes.starRating).toBe(0);
                expect(attributes.maxCombo).toBe(0);
            });

            it("Bananas and tiny droplets do not count towards the combo", () => {
                const {workingBeatmap} = convert([
                    fruitsAt(undefined, 100, 200),
                    "256,192,3000,12,0,5000"
                ].join("\n"));

                const attributes = new CatchDifficultyCalculator(workingBeatmap).calculate();
                expect(attributes.maxCombo).toBe(2);
            });

            it("A faster beatmap is harder", () => {
                const {workingBeatmap} = convert(fruitsAt(300, 50, 250, 50, 250));
                const mods = [new CatchModDoubleTime()];

                const plain = new CatchDifficultyCalculator(workingBeatmap).calculate();
                const fast = new CatchDifficultyCalculator(workingBeatmap).calculate(mods);

                expect(fast.starRating).toBeGreaterThan(plain.starRating);
            });

            it("Easy makes a catch beatmap harder to rate not easier", async () => {
                const files = beatmapFiles();
                const path = files.find(
                    f => basename(f) === "Marika - Knowing short ver. (Konei) [Rain].osu"
                )!;

                const {gotHyperdashes: plainHyperdashes, attributes: plain} = await play(path, []);
                const {gotHyperdashes: easyHyperdashes, attributes: easy} = await play(path, ["EZ"]);

                expect(easy.starRating).toBeGreaterThan(plain.starRating);
                expect(easyHyperdashes).toBeLessThan(plainHyperdashes);
            });

            it("Missing everything is worth nothing", () => {
                const positions: number[] = [];
                for (let i = 0; i < 10; i++)
                    positions.push(i * 30);

                const {workingBeatmap, playableBeatmap} = convert(fruitsAt(undefined, ...positions));
                const attributes = new CatchDifficultyCalculator(workingBeatmap).calculate();
                const scoreInfo = new ScoreInfo(
                    playableBeatmap.beatmapInfo,
                    [],
                    0,
                    0,
                    undefined,
                    new Map([
                        [HitResult.Miss, 10]
                    ])
                );
                const performance = new CatchPerformanceCalculator().calculate(scoreInfo, attributes);

                expect(performance.pp).toBe(0);
            });
        });

        describe("MovementEvaluator", () => {
            function difficultyObjects(hitObjects: string, circleSize = 4): DifficultyHitObject[] {
                const {playableBeatmap} = convert(hitObjects, circleSize);

                const objects: DifficultyHitObject[] = [];
                const flows: Flow[] = [];

                const mods: Mod[] = [];
                const clockRate = ModUtils.calculateRateWithMods(mods);
                const difficulty = playableBeatmap.beatmapInfo.difficulty;
                let lastObject: CatchHitObject | undefined;

                let halfCatcherWidth = toF32(
                    Catch.calculateCatchWidth(difficulty) * toF32(0.5)
                );
                halfCatcherWidth = toF32(
                    halfCatcherWidth * toF32(
                        1 - toF32(
                            Math.max(
                                0,
                                toF32(difficulty.circleSize - toF32(6))
                            ) * toF32(0.0625)
                        )
                    )
                );

                for (const hitObject of CatchBeatmap.getPalpableObjects(playableBeatmap.hitObjects)) {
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

            function difficulties(objects: string, circleSize = 4): number[] {
                return difficultyObjects(objects, circleSize)
                    .map(o => MovementEvaluator.evaluateDifficultyOf(o, circleSize));
            }

            it("Standing still is worth nothing", () => {
                const values = difficulties(
                    fruitsAt(200, ...Array.from({length: 6}, () => 200))
                );
                expect(values).toEqual(Array.from({length: 5}, () => 0));
            });

            it("Moving further is harder", () => {
                const short = difficulties(fruitsAt(200, 200, 230, 200, 230));
                const long = difficulties(fruitsAt(200, 120, 320, 120, 320));

                expect(sum(long)).toBeGreaterThan(sum(short));
            });

            it("Turning around is harder than carrying on", () => {
                const onwards = difficulties(fruitsAt(200, 100, 200, 300, 400));
                const backAndForth = difficulties(fruitsAt(200, 100, 200, 100, 200));

                expect(sum(backAndForth)).toBeGreaterThan(sum(onwards));
            });

            it("A steady run settles into a rhythm", () => {
                const run = difficulties(fruitsAt(
                    200, ...Array.from({length: 12}, (_, i) => 80 + i * 40)
                ));

                expect(run[9]).toBeLessThan(run[1]);
                expect(run.slice(1, 10)).toEqual(
                    run.slice(1, 10).sort((a, b) => b - a)
                );
            });

            it("A dash that only just reaches is the hardest thing in catch", () => {
                const objects = difficultyObjects(fruitsAt(150, 20, 220, 20, 220));

                const onTheEdge = objects.filter(
                    o => o instanceof CatchDifficultyHitObject
                        && o.lastObject.distanceToHyperDash > 0
                        && o.lastObject.distanceToHyperDash <= 30
                ) as CatchDifficultyHitObject[];
                expect(onTheEdge.length).toBeGreaterThan(0);

                for (const difficultObject of onTheEdge) {
                    const withBonus = MovementEvaluator.evaluateDifficultyOf(difficultObject, 4);
                    const spare = difficultObject.lastObject.distanceToHyperDash;
                    difficultObject.lastObject.distanceToHyperDash = 30 + 1;

                    const withoutBonus = MovementEvaluator.evaluateDifficultyOf(difficultObject, 4);
                    difficultObject.lastObject.distanceToHyperDash = spare;

                    expect(withBonus).toBeGreaterThan(withoutBonus);
                }
            });

            it("A hyper dash gets no edge bonus", () => {
                const objects = difficultyObjects(
                    fruitsAt(150, 20, 400, 20, 400)
                ) as CatchDifficultyHitObject[];

                const hyper = objects.filter(o => o.lastObject.hyperDash);
                expect(hyper.length).toBeGreaterThan(0);

                for (const diffObject of hyper) {
                    expect(diffObject.lastObject.distanceToHyperDash).toBe(0);

                    const withZero = MovementEvaluator.evaluateDifficultyOf(diffObject, 4);
                    diffObject.lastObject.distanceToHyperDash = 21;
                    const withoutEdge = MovementEvaluator.evaluateDifficultyOf(diffObject, 4);

                    expect(withZero).toEqual(approximate(withoutEdge));
                }
            });
        });
    });

    describe("Objects", () => {
        describe("CatchObjects", () => {
            it("A position is kept at the precision osu stores it in", () => {
                const fruit = new Fruit();
                fruit.startTime = 0;
                fruit.x = 1 / 3;

                expect(fruit.originalX).toEqual(toF32(1 / 3));
                expect(fruit.originalX).not.toEqual(1 / 3);
            });

            it("An offset position stays on the playfield", () => {
                const fruit = new Fruit();
                fruit.startTime = 0;
                fruit.x = 10;
                fruit.xOffset = -100;

                expect(fruit.effectiveX).toBe(0);

                fruit.originalX = Catch.width - 10;
                fruit.xOffset = 100;

                expect(fruit.effectiveX).toBe(Catch.width);
            });

            it("The offset is added at single precision", () => {
                const fruit = new Fruit();
                fruit.startTime = 0;
                fruit.x = 1;
                fruit.xOffset = 1 / 3;

                expect(fruit.effectiveX).toEqual(toF32(1 + toF32(1 / 3)));
            });

            it.each([0, 2, 4, 5, 7, 10])
            ("The catch width narrows as the circle size grows (circleSize: %s)", (circleSize) => {
                const difficulty = new BeatmapDifficulty();
                difficulty.circleSize = circleSize;

                const narrower = new BeatmapDifficulty();
                narrower.circleSize = circleSize + 0.5;

                expect(Catch.calculateCatchWidth(difficulty)).toBeGreaterThan(Catch.calculateCatchWidth(narrower));
            });

            it("A juice stream drops fruit at both ends", () => {
                const {playableBeatmap} = convert("0,192,1000,2,0,L|100:192,1,100");

                const stream = playableBeatmap.hitObjects[0] as JuiceStream;
                expect(stream).toBeInstanceOf(JuiceStream);

                const fruit = stream.nestedHitObjects.filter(n => n instanceof Fruit);

                expect(fruit.length).toBe(2);
                expect(fruit[0].startTime).toEqual(stream.startTime);
                expect(fruit[1].startTime).toEqual(approximate(stream.endTime));
            });

            it("A juice stream fills a long gap with tiny droplets", () => {
                const {playableBeatmap} = convert("0,192,1000,2,0,L|400:192,1,400");
                const stream = playableBeatmap.hitObjects[0] as JuiceStream;
                const tiny = stream.nestedHitObjects.filter(n => n instanceof TinyDroplet);

                expect(tiny.length).toBeGreaterThan(0);

                for (const tinyDroplet of tiny) {
                    expect(tinyDroplet.startTime).toBeGreaterThan(stream.startTime);
                    expect(tinyDroplet.startTime).toBeLessThan(stream.endTime);
                }
            });

            it("A repeated juice stream drops fruit at every node", () => {
                const {playableBeatmap} = convert("0,192,1000,2,0,L|100:192,3,100");
                const stream = playableBeatmap.hitObjects[0] as JuiceStream;
                const fruit = stream.nestedHitObjects.filter(n => n instanceof Fruit);

                expect(spanCount(stream)).toBe(3);
                expect(fruit.length).toBe(4);
            });

            it("A banana shower drops bananas across the playfield", () => {
                const {playableBeatmap} = convert("256,192,1000,12,0,3000");

                const shower = playableBeatmap.hitObjects[0] as BananaShower;
                expect(shower).toBeInstanceOf(BananaShower);

                const bananas = shower.nestedHitObjects.filter(n => n instanceof Banana);

                expect(bananas.length).toBeGreaterThan(1);
                expect(new Set(bananas.map(b => b.effectiveX)).size).toBeGreaterThan(1);
            });

            it("A tiny droplet is still a droplet", () => {
                expect(new TinyDroplet()).toBeInstanceOf(Droplet);
            });

            it("A fruit falls where the beatmap put it", () => {
                const {playableBeatmap} = convert(fruitsAt(undefined, 100, 200, 300));
                const hitObjects = playableBeatmap.hitObjects as CatchHitObject[];

                expect(hitObjects.map(h => h.effectiveX)).toEqual([100, 200, 300]);
                expect(hitObjects.every(h => h instanceof Fruit)).toBeTruthy();
            });
        });
    });
});