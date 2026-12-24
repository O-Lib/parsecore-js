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
    ManiaDifficultyAttributes,
    ManiaPerformanceAttributes
} from "../src";
import {Beatmap, 
    BeatmapDecoder,BeatmapDifficulty, 
    HitResult,
    ManiaDifficultyCalculator, ManiaModDoubleTime, ManiaModDualStages, ManiaModEasy, ManiaModHalfTime, ManiaModHardRock,
    type ManiaModKey,
    ManiaModKey1,
    ManiaModKey2,
    ManiaModKey3,
    ManiaModKey4,
    ManiaModKey5,
    ManiaModKey6,
    ManiaModKey7,
    ManiaModKey8,
    ManiaModKey9,
    ManiaModKey10,
    ManiaPerformanceCalculator,
    type Mod,
    ScoreInfo,
    WorkingBeatmap 
} from "../src";
import {HitSampleInfo} from "../src/Parse/Audio";
import {ControlPointInfo} from "../src/Parse/Sections/ControlPointInfo";
import type {HitObject} from "../src/Ruleset/Objects/HitObject";
import {LegacyBeatmapConversionDifficultyInfo} from "../src/Ruleset/Score/Legacy";
import {type ManiaBeatmap, ManiaBeatmapConverter} from "../src/RulesetMania/Beatmaps";
import {Mania} from "../src/RulesetMania/Mania";
import {HoldNote, HoldNoteBody} from "../src/RulesetMania/Objects/HoldNote";
import {ManiaHitObject} from "../src/RulesetMania/Objects/ManiaHitObject";
import {HeadNote, Note, TailNote} from "../src/RulesetMania/Objects/Note";
import {ManiaHitWindows} from "../src/RulesetMania/Score/ManiaHitWindows";
import {Osu} from "../src/RulesetOsu/Osu";
import {toInt} from "../src/Utils/ConvertNumber";
import {approximate, beatmapFiles} from "./TestUtils";

describe("Ruleset - osu!mania", () => {
    const maniaHeader = (keys: number, od: number) =>
        [
            "osu file format v14",
            "[General]\nMode: 3",
            "[Difficulty]",
            `HPDrainRate:5\nCircleSize:${keys}\nApproachRate:5\nOverallDifficulty:${od}\nSliderMultiplier:1.4`,
            "SliderTickRate:1",
            "[TimingPoints]\n0,500,4,2,0,60,1,0",
            "[HitObjects]"
        ].join("\n");

    const osuHeader = (od: number) =>
        [
            "osu file format v14",
            "[General]\nMode: 0",
            "[Difficulty]",
            `HPDrainRate:5\nCircleSize:4\nApproachRate:9\nOverallDifficulty:${od}\nSliderMultiplier:1.4`,
            "SliderTickRate:1",
            "[TimingPoints]\n0,500,4,2,0,60,1,0",
            "[HitObjects]"
        ].join("\n");

    function decodeMania(objects: string, keys = 4, od = 7): Beatmap {
        return BeatmapDecoder.fromText([maniaHeader(keys, od), objects].join("\n"));
    }

    function decodeOsu(objects: string, od = 7): Beatmap {
        return BeatmapDecoder.fromText([osuHeader(od), objects].join("\n"));
    }

    function convert(decoded: Beatmap, mods: Mod[] = []): { workingBeatmap: WorkingBeatmap, playableBeatmap: Beatmap } {
        const workingBeatmap = new WorkingBeatmap(decoded);

        return {
            workingBeatmap,
            playableBeatmap: workingBeatmap.getPlayableBeatmap(mods, 3)
        };
    }

    function columnToX(column: number, keys: number): number {
        return toInt((column + 0.5) * 512 / keys);
    }

    function notesIn(keys = 4, gap = 250, ...columns: number[]): string {
        return Array.from({length: columns.length}, (_, i) =>
            `${columnToX(columns[i], keys)},192,${1000 + toInt(i * gap)},1,0`
        ).join("\n");
    }

    function holdNote(column: number, start: number, end: number, keys = 4): string {
        return `${columnToX(column, keys)},192,${toInt(start)},128,0,${toInt(end)}`;
    }

    describe("Beatmaps", () => {
        describe("ManiaBeatmapConverter", () => {
            class EmptyBeatmap extends Beatmap {
                public override hitObjects: HitObject[] = [];
            }

            const wandering = [60, 180, 300, 420, 150, 380];

            const KEY_MODS = {
                1: ManiaModKey1,
                2: ManiaModKey2,
                3: ManiaModKey3,
                4: ManiaModKey4,
                5: ManiaModKey5,
                6: ManiaModKey6,
                7: ManiaModKey7,
                8: ManiaModKey8,
                9: ManiaModKey9,
                10: ManiaModKey10
            } as const;

            function circles(count: number, gap = 250, positions: readonly number[] = [256]): string {
                return Array.from({length: count}, (_, i) =>
                    `${positions[i % positions.length]},192,${1000 + toInt(i * gap)},1,0`
                ).join("\n");
            }

            function columns(difficulty: LegacyBeatmapConversionDifficultyInfo): number {
                return new ManiaBeatmapConverter(new EmptyBeatmap(), difficulty).totalColumns;
            }

            function keyMod(keys: number): ManiaModKey {
                const mod = KEY_MODS[keys as keyof typeof KEY_MODS];

                if (!mod)
                    throw new RangeError(`No key mod for ${keys}`);

                return new mod();
            }

            it("A mania beatmap takes its columns from its circle size", () => {
                for (const keys of [4, 5, 7]) {
                    const {playableBeatmap} = convert(decodeMania(notesIn(keys, undefined, 0), keys));

                    expect((playableBeatmap as ManiaBeatmap).totalColumns).toBe(keys);
                }
            });

            it("A beatmap of mostly circles becomes seven keys", () => {
                const difficulty = new LegacyBeatmapConversionDifficultyInfo();
                difficulty.sourceRuleset = new Osu().rulesetInfo;
                difficulty.circleSize = 4;
                difficulty.overallDifficulty = 7;
                difficulty.totalObjectCount = 100;
                difficulty.endTimeObjectCount = 10;

                expect(columns(difficulty)).toBe(7);
            });

            it("A beatmap of mostly held objects becomes four or five keys", () => {
                const difficulty = (od: number) => {
                    const difficulty = new LegacyBeatmapConversionDifficultyInfo();
                    difficulty.sourceRuleset = new Osu().rulesetInfo;
                    difficulty.circleSize = 4;
                    difficulty.totalObjectCount = 100;
                    difficulty.overallDifficulty = od;
                    difficulty.endTimeObjectCount = 70;

                    return difficulty;
                };

                expect(columns(difficulty(3))).toBe(4);
                expect(columns(difficulty(7))).toBe(5);
            });

            it("A high circle size pushes the column count up", () => {
                const difficulty = (cs: number) => {
                    const difficulty = new LegacyBeatmapConversionDifficultyInfo();
                    difficulty.sourceRuleset = new Osu().rulesetInfo;
                    difficulty.circleSize = cs;
                    difficulty.totalObjectCount = 100;
                    difficulty.overallDifficulty = 3;
                    difficulty.endTimeObjectCount = 40;

                    return difficulty;
                };

                expect(columns(difficulty(2))).toBe(4);
                expect(columns(difficulty(5))).toBe(6);
            });

            it("An empty beatmap falls back to the difficulty", () => {
                const difficulty = (od: number) => {
                    const difficulty = new LegacyBeatmapConversionDifficultyInfo();
                    difficulty.sourceRuleset = new Osu().rulesetInfo;
                    difficulty.circleSize = 4;
                    difficulty.totalObjectCount = 0;
                    difficulty.overallDifficulty = od;

                    return difficulty;
                };

                expect(columns(difficulty(0))).toBe(4);
                expect(columns(difficulty(5))).toBe(6);
                expect(columns(difficulty(9))).toBe(7);
            });

            it("A mania beatmap never has fewer than one column", () => {
                const difficulty = new LegacyBeatmapConversionDifficultyInfo();
                difficulty.sourceRuleset = new Mania().rulesetInfo;
                difficulty.circleSize = 0;

                expect(columns(difficulty)).toBe(1);
            });

            it("A converted beatmap always comes out the same", () => {
                const decoded = decodeOsu(circles(40));

                const {playableBeatmap: firstBeatmap} = convert(decoded);
                const {playableBeatmap: secondBeatmap} = convert(decoded);

                const first = firstBeatmap.hitObjects
                    .filter(h => h instanceof ManiaHitObject)
                    .map(h => h.column);

                const second = secondBeatmap.hitObjects
                    .filter(h => h instanceof ManiaHitObject)
                    .map(h => h.column);

                expect(first.length).toBeGreaterThan(0);
                expect(second.length).toBeGreaterThan(0);
                expect(first).toEqual(second);
            });

            it("The seed comes from the beatmap's own settings", () => {
                const objects = circles(40, undefined, wandering);

                const {playableBeatmap: lenientBeatmap} = convert(decodeOsu(objects, 3));
                const {playableBeatmap: strictBeatmap} = convert(decodeOsu(objects, 9));

                const lenient = lenientBeatmap.hitObjects
                    .filter(h => h instanceof ManiaHitObject)
                    .map(h => h.column);

                const strict = strictBeatmap.hitObjects
                    .filter(h => h instanceof ManiaHitObject)
                    .map(h => h.column);

                expect(lenient).not.toEqual(strict);
            });

            it("A run of circles on one spot is mirrored rather than drawn", () => {
                const objects = circles(40);

                const {playableBeatmap: lenientBeatmap} = convert(decodeOsu(objects, 3));
                const {playableBeatmap: strictBeatmap} = convert(decodeOsu(objects, 9));

                const lenient = lenientBeatmap.hitObjects
                    .filter(h => h instanceof ManiaHitObject)
                    .map(h => h.column);

                const strict = strictBeatmap.hitObjects
                    .filter(h => h instanceof ManiaHitObject)
                    .map(h => h.column);

                expect(lenient).toEqual(strict);
            });

            it("A key mod sets the column count of a convert", () => {
                const decoded = decodeOsu(circles(30));

                const {playableBeatmap: firstBeatmap} = convert(decoded, [new ManiaModKey4()]);
                const {playableBeatmap: secondBeatmap} = convert(decoded, [new ManiaModKey7()]);
                const {playableBeatmap: thirdBeatmap} = convert(decoded, [new ManiaModKey9()]);

                expect((firstBeatmap as ManiaBeatmap).totalColumns).toBe(4);
                expect((secondBeatmap as ManiaBeatmap).totalColumns).toBe(7);
                expect((thirdBeatmap as ManiaBeatmap).totalColumns).toBe(9);
            });

            it("A key mod leaves a mania beatmap alone", () => {
                const decoded = decodeMania(
                    notesIn(4, undefined, 0, 1, 2, 3),
                    4
                );
                const {playableBeatmap} = convert(decoded, [new ManiaModKey7()]);

                expect((playableBeatmap as ManiaBeatmap).totalColumns).toBe(4);
            });

            it("Dual stages doubles a convert", () => {
                const {playableBeatmap} = convert(decodeOsu(circles(30)), [new ManiaModDualStages()]);
                const beatmap = playableBeatmap as ManiaBeatmap;

                expect(beatmap.stages.length).toBe(2);
                expect(beatmap.totalColumns).toBe(beatmap.stages[0].columns * 2);
            });

            it("Dual stages leaves a mania beatmap alone", () => {
                const {playableBeatmap} = convert(
                    decodeMania(notesIn(4, undefined, 0, 1), 4),
                    [new ManiaModDualStages()]
                );

                expect((playableBeatmap as ManiaBeatmap).stages.length).toBe(1);
            });

            it("Every note lands on the stage", () => {
                for (const keys of [4, 5, 6, 7, 8, 9]) {
                    const {playableBeatmap} = convert(
                        decodeOsu(circles(60, 140, wandering)),
                        [keyMod(keys)]
                    );
                    const beatmap = playableBeatmap as ManiaBeatmap;

                    expect(beatmap.totalColumns).toBe(keys);
                    expect(beatmap.hitObjects.every(h => h.column >= 0 && h.column < keys)).toBeTruthy();
                }
            });

            it("A spinner becomes a hold when it is long enough", () => {
                const {playableBeatmap: longSpinner} = convert(decodeOsu("256,192,1000,12,0,2000"));
                const {playableBeatmap: shortSpinner} = convert(decodeOsu("256,192,1000,12,0,1050"));

                expect(longSpinner.hitObjects[0]).toBeInstanceOf(HoldNote);
                expect(shortSpinner.hitObjects[0]).toBeInstanceOf(Note);
                expect(shortSpinner.hitObjects[0]).not.toBeInstanceOf(HoldNote);
            });

            it("A slider becomes more than one object", () => {
                const {playableBeatmap} = convert(decodeOsu("100,192,1000,2,0,L|300:192,2,200"));
                expect(playableBeatmap.hitObjects.length).toBeGreaterThan(1);
            });

            it("An osu beatmap is playable by mania", () => {
                expect(new ManiaBeatmapConverter(decodeOsu(circles(3))).canConvert()).toBeTruthy();
            });

            it("A hold written for mania survives a round trip", () => {
                for (const keys of [4, 7]) {
                    const {playableBeatmap} = convert(
                        decodeMania(holdNote(1, 1000, 2000, keys), keys)
                    );
                    const held = playableBeatmap.hitObjects[0] as HoldNote;

                    expect(held).toBeInstanceOf(HoldNote);
                    expect(held.column).toBe(1);
                    expect([held.startTime, held.endTime]).toEqual([1000, 2000]);
                }
            });
        });
    });

    describe("Difficulty", () => {
        describe("ManiaCalculators", () => {
            const MODS: Record<string, new () => Mod> = {
                "DT": ManiaModDoubleTime,
                "HT": ManiaModHalfTime,
                "EZ": ManiaModEasy,
                "4K": ManiaModKey4,
                "7K": ManiaModKey7
            };

            const golden = [
                {
                    name: "fripSide - only my railgun (TV Size) (DJPop) [4K NM].osu",
                    mods: "",
                    columns: 4,
                    counts: {notes: 209, holds: 8},
                    maxCombo: 403,
                    starRating: 1.2796036150956442,
                    pp: 10.616794010194964
                },
                {
                    name: "fripSide - only my railgun (TV Size) (DJPop) [4K NM].osu",
                    mods: "DT",
                    columns: 4,
                    counts: {notes: 209, holds: 8},
                    maxCombo: 403,
                    starRating: 1.6268548646905983,
                    pp: 19.146933485165704
                },
                {
                    name: "nayuta - Toki wo Kizamu Uta (Hanyuu) [7K MX].osu",
                    mods: "",
                    columns: 7,
                    counts: {notes: 1209, holds: 55},
                    maxCombo: 2147,
                    starRating: 3.4539453771097075,
                    pp: 120.66034408521782
                },
                {
                    name: "nayuta - Toki wo Kizamu Uta (Hanyuu) [7K MX].osu",
                    mods: "HT",
                    columns: 7,
                    counts: {notes: 1209, holds: 55},
                    maxCombo: 2147,
                    starRating: 2.775926512576752,
                    pp: 72.79707339646171
                },
                {
                    name: "Kenji Ninuma - DISCOPRINCE (peppy) [Normal].osu",
                    mods: "",
                    columns: 7,
                    counts: {notes: 249, holds: 46},
                    maxCombo: 761,
                    starRating: 1.94569349292187,
                    pp: 29.659461210841453
                },
                {
                    name: "Kenji Ninuma - DISCOPRINCE (peppy) [Normal].osu",
                    mods: "4K",
                    columns: 4,
                    counts: {notes: 250, holds: 41},
                    maxCombo: 735,
                    starRating: 1.8234245215362206,
                    pp: 25.382302844395777
                },
                {
                    name: "IOSYS - Endless Tewi-ma Park (Kurosanyan) [Drafura's Rain].osu",
                    mods: "",
                    columns: 7,
                    counts: {notes: 1662, holds: 62},
                    maxCombo: 1872,
                    starRating: 4.2975852402576065,
                    pp: 201.20203865316552
                },
                {
                    name: "IOSYS - Endless Tewi-ma Park (Kurosanyan) [Drafura's Rain].osu",
                    mods: "7K",
                    columns: 7,
                    counts: {notes: 1662, holds: 62},
                    maxCombo: 1872,
                    starRating: 4.2975852402576065,
                    pp: 201.20203865316552
                },
                {
                    name: "Chata - First Love (Laurier) [Insane].osu",
                    mods: "",
                    columns: 7,
                    counts: {notes: 882, holds: 463},
                    maxCombo: 2234,
                    starRating: 2.5296923102087066,
                    pp: 59.26911576140199
                },
                {
                    name: "Chata - First Love (Laurier) [Insane].osu",
                    mods: "EZ",
                    columns: 7,
                    counts: {notes: 882, holds: 463},
                    maxCombo: 2234,
                    starRating: 2.5296923102087066,
                    pp: 29.634557880700996
                }
            ];

            const chordOrders = [
                {
                    order: [0, 1, 2, 3],
                    starRating: 0.19737090736447316
                },
                {
                    order: [3, 2, 1, 0],
                    starRating: 0.19737090736447316
                },
                {
                    order: [2, 0, 3, 1],
                    starRating: 0.19737090736447316
                },
                {
                    order: [1, 3, 0, 2],
                    starRating: 0.1880664506889972
                }
            ];

            async function play(
                path: string, acronyms: string[]
            ): Promise<{
                playableBeatmap: ManiaBeatmap,
                gotCounts: { notes: number, holds: number },
                diffAttributes: ManiaDifficultyAttributes,
                perfAttributes: ManiaPerformanceAttributes
            }> {
                const mods = acronyms.map(a => {
                    if (!(a in MODS))
                        throw new Error(`Unknown mod acronym: ${a}`);

                    return new MODS[a]();
                });
                const decoded = await BeatmapDecoder.fromPath(path);
                const workingBeatmap = new WorkingBeatmap(decoded);
                const playableBeatmap = workingBeatmap.getPlayableBeatmap(mods, 3);
                const diffAttributes = new ManiaDifficultyCalculator(workingBeatmap).calculate(mods) as ManiaDifficultyAttributes;

                const notes = playableBeatmap.hitObjects.filter(h => h instanceof Note).length;
                const holds = playableBeatmap.hitObjects.filter(h => h instanceof HoldNote).length;

                const scoreInfo = new ScoreInfo(
                    decoded.beatmapInfo,
                    mods,
                    diffAttributes.maxCombo,
                    1,
                    undefined,
                    new Map<HitResult, number>([
                        [HitResult.Perfect, notes + holds * 2]
                    ])
                );
                const perfAttributes = new ManiaPerformanceCalculator().calculate(scoreInfo, diffAttributes) as ManiaPerformanceAttributes;

                return {
                    playableBeatmap: playableBeatmap as ManiaBeatmap,
                    gotCounts: {notes, holds},
                    diffAttributes,
                    perfAttributes
                };
            }

            function noteLine(column: number, time: number): string {
                return `${toInt((column + 0.5) * 512 / 4)},192,${time},1,0`;
            }

            it.each(
                golden.map(
                    c =>
                        ({
                            ...c, id: `${c.name.split(" - ")[0]}${c.mods ? `+${c.mods}` : ""}`
                        })
                )
            )("A beatmap matches osu ($id)", async ({name, mods, columns, counts, maxCombo, starRating, pp}) => {
                const beatmaps = beatmapFiles();

                const path = beatmaps.find(f => basename(f) === name)!;
                expect(path).toBeDefined();

                const {playableBeatmap, gotCounts, diffAttributes, perfAttributes} = await play(
                    path, mods ? mods.split(",") : []
                );

                expect(playableBeatmap.totalColumns).toBe(columns);
                expect(gotCounts).toEqual(counts);
                expect(diffAttributes.maxCombo).toBe(maxCombo);
                expect(diffAttributes.starRating).toEqual(approximate(starRating, {rel: 1e-14}));
                expect(perfAttributes.pp).toEqual(approximate(pp, {rel: 1e-14}));
            });

            it("An empty beatmap rates at zero", () => {
                const {workingBeatmap} = convert(decodeMania(""));
                const diffAttributes = new ManiaDifficultyCalculator(workingBeatmap).calculate();

                expect(diffAttributes.starRating).toBe(0);
                expect(diffAttributes.maxCombo).toBe(0);
            });

            it("A hold is worth combo for every tenth of a second", () => {
                const {workingBeatmap} = convert(
                    decodeMania(holdNote(0, 1000, 1550, 4), 4)
                );
                const diffAttributes = new ManiaDifficultyCalculator(workingBeatmap).calculate();

                expect(diffAttributes.maxCombo).toBe(6);
            });

            it("A faster beatmap is harder", () => {
                const objects = notesIn(
                    4, 200, ...Array.from({length: 60}, (_, i) => i % 4)
                );
                const decoded = decodeMania(objects, 4);
                const {workingBeatmap} = convert(decoded);
                const mods = [new ManiaModDoubleTime()];

                const plain = new ManiaDifficultyCalculator(workingBeatmap).calculate();
                const fast = new ManiaDifficultyCalculator(workingBeatmap).calculate(mods);

                expect(plain.starRating).toBeLessThan(fast.starRating);
                expect(plain.starRating).toEqual(1.2219015455650597);
                expect(fast.starRating).toEqual(1.5191211086119376);
            });

            it.each(chordOrders)
            ("The order a chord is written in can change the rating $order", ({order, starRating}) => {
                const objects = [
                    ...order.map(column => noteLine(column, 1000)),
                    noteLine(0, 1600)
                ].join("\n");

                const {workingBeatmap} = convert(decodeMania(objects, 4));
                const diffAttributes = new ManiaDifficultyCalculator(workingBeatmap).calculate();

                expect(diffAttributes.starRating).toEqual(starRating);
            });

            it("Easy halves what a score is worth", async () => {
                const beatmaps = beatmapFiles();
                const path = beatmaps.find(
                    f => basename(f) === "Chata - First Love (Laurier) [Insane].osu"
                )!;

                const {diffAttributes: plainAttributes, perfAttributes: plain} = await play(path, []);
                const {diffAttributes: easyAttributes, perfAttributes: easy} = await play(path, ["EZ"]);

                expect(easyAttributes.starRating).toEqual(plainAttributes.starRating);
                expect(easy.pp).toEqual(approximate(plain.pp * 0.5));
            });

            it("Nothing is awarded below eighty per cent", () => {
                const {workingBeatmap, playableBeatmap} = convert(
                    decodeMania(notesIn(4, undefined, 0, 1, 2, 3), 4)
                );
                const diffAttributes = new ManiaDifficultyCalculator(workingBeatmap).calculate();
                const poor = new ScoreInfo(
                    playableBeatmap.beatmapInfo,
                    [],
                    0,
                    0,
                    undefined,
                    new Map<HitResult, number>([
                        [HitResult.Meh, 4]
                    ])
                );

                expect(new ManiaPerformanceCalculator().calculate(poor, diffAttributes).pp).toBe(0);
            });

            it("A three hundred and twenty is worth more than a three hundred", () => {
                const {workingBeatmap, playableBeatmap} = convert(
                    decodeMania(notesIn(4, undefined, 0, 1, 2, 3), 4)
                );
                const diffAttributes = new ManiaDifficultyCalculator(workingBeatmap).calculate();

                const worth = (hitResult: HitResult) => {
                    const scoreInfo = new ScoreInfo(
                        playableBeatmap.beatmapInfo,
                        [],
                        diffAttributes.maxCombo,
                        1,
                        undefined,
                        new Map<HitResult, number>([
                            [hitResult, 4]
                        ])
                    );

                    return new ManiaPerformanceCalculator().calculate(scoreInfo, diffAttributes).pp;
                };

                expect(worth(HitResult.Perfect)).toBeGreaterThan(0);
                expect(worth(HitResult.Great)).toBeGreaterThan(0);
                expect(worth(HitResult.Perfect)).toBeGreaterThan(worth(HitResult.Great));
            });
        });
    });

    describe("Objects", () => {
        describe("ManiaObjects", () => {
            function apply(holdNote: HoldNote): void {
                holdNote.applyDefaults(new ControlPointInfo(), new BeatmapDifficulty());
            }

            it("A note belongs to a column", () => {
                const note = new Note();
                note.startTime = 1000;
                note.column = 3;

                expect(note.startTime).toBe(1000);
                expect(note.column).toBe(3);
            });

            it("A column is written out as a position", () => {
                const note = new Note();
                note.startTime = 0;
                note.column = 5;

                expect(note.x).toBe(5);
            });

            it("A hold note is played through its ends", () => {
                const holdNote = new HoldNote();
                holdNote.startTime = 1000;
                holdNote.duration = 500;
                holdNote.column = 2;
                apply(holdNote);

                expect(holdNote.head).toBeInstanceOf(HeadNote);
                expect(holdNote.tail).toBeInstanceOf(TailNote);
                expect(holdNote.body).toBeInstanceOf(HoldNoteBody);
                expect(holdNote.head?.startTime).toBe(1000);
                expect(holdNote.tail?.startTime).toBe(1500);
                expect(holdNote.body?.duration).toBe(500);
                expect(holdNote.endTime).toBe(1500);
            });

            it("Moving a hold drags its ends along", () => {
                const holdNote = new HoldNote();
                holdNote.startTime = 1000;
                holdNote.duration = 500;
                holdNote.column = 2;
                apply(holdNote);

                holdNote.startTime = 2000;

                expect(holdNote.head?.startTime).toBe(2000);
                expect(holdNote.tail?.startTime).toBe(2500);
            });

            it("Resizing a hold moves its tail", () => {
                const holdNote = new HoldNote();
                holdNote.startTime = 1000;
                holdNote.duration = 500;
                holdNote.column = 2;
                apply(holdNote);

                holdNote.duration = 900;

                expect(holdNote.head?.startTime).toBe(1000);
                expect(holdNote.tail?.startTime).toBe(1900);
            });

            it("Moving a hold sideways drags its ends along", () => {
                const holdNote = new HoldNote();
                holdNote.startTime = 1000;
                holdNote.duration = 500;
                holdNote.column = 2;
                apply(holdNote);

                holdNote.column = 5;

                expect(holdNote.head?.column).toBe(5);
                expect(holdNote.tail?.column).toBe(5);
            });

            it("A hold only sounds where it starts", () => {
                const holdNote = new HoldNote();
                holdNote.startTime = 0;
                holdNote.duration = 100;
                holdNote.column = 0;
                holdNote.samples = [new HitSampleInfo("hitnormal")];

                const nodeSamples = HoldNote.createDefaultNodeSamples(holdNote);
                expect(nodeSamples).toEqual([holdNote.samples, []]);
            });

            it("A hold body is never hit on its own", () => {
                const holdBody = new HoldNoteBody();
                holdBody.startTime = 0;
                holdBody.duration = 500;
                holdBody.column = 0;

                expect(holdBody.createJudgement().minResult).toBe(HitResult.ComboBreak);
                expect(holdBody.createJudgement().maxResult).toBe(HitResult.IgnoreHit);
            });

            it("A hold itself is never hit either", () => {
                const holdNote = new HoldNote();
                holdNote.startTime = 0;
                holdNote.duration = 500;
                holdNote.column = 0;

                expect(holdNote.createJudgement().maxResult).toBe(HitResult.IgnoreHit);
            });

            it("A mania beatmap keeps the columns it was written for", () => {
                const {playableBeatmap} = convert(
                    decodeMania(notesIn(undefined, undefined, 0, 1, 2, 3), 4)
                );
                const beatmap = playableBeatmap as ManiaBeatmap;

                expect(beatmap.totalColumns).toBe(4);
                expect(beatmap.hitObjects.map(h => h.column)).toEqual([0, 1, 2, 3]);
                expect(beatmap.hitObjects.every(h => h instanceof Note)).toBeTruthy();
            });

            it("A mania hold passes through as a hold", () => {
                const {playableBeatmap} = convert(
                    decodeMania(holdNote(2, 1000, 1800, 4), 4)
                );
                const held = playableBeatmap.hitObjects[0] as HoldNote;

                expect(held).toBeInstanceOf(HoldNote);
                expect(held.column).toBe(2);
                expect(held.startTime).toBe(1000);
                expect(held.endTime).toBe(1800);
            });
        });
    });

    describe("Score", () => {
        describe("ManiaHitWindows", () => {
            const RESULTS = [
                HitResult.Perfect,
                HitResult.Great,
                HitResult.Good,
                HitResult.Ok,
                HitResult.Meh,
                HitResult.Miss
            ] as const;

            function windows(
                {
                    od = 5,
                    speedChange = 1,
                    difficultyMultiplier = 1,
                    classicMod = false,
                    scoreV2Mod = false,
                    isConvert = false
                } = {}
            ): number[] {
                const hitWindows = new ManiaHitWindows();
                hitWindows.setDifficulty(od);
                hitWindows.speedMultiplier = speedChange;
                hitWindows.difficultyMultiplier = difficultyMultiplier;
                hitWindows.classicMod = classicMod;
                hitWindows.scoreV2Mod = scoreV2Mod;
                hitWindows.isConvert = isConvert;

                return RESULTS.map(r => hitWindows.windowFor(r));
            }

            it("The windows at the middle difficulty match osu", () => {
                expect(windows({od: 5})).toEqual([19.5, 49.5, 82.5, 112.5, 136.5, 173.5]);
            });

            it("The windows tighten as the difficulty rises", () => {
                const lenient = windows({od: 0});
                const strict = windows({od: 10});

                expect(strict.length).toEqual(lenient.length);
                expect(lenient).toEqual([22.5, 64.5, 97.5, 127.5, 151.5, 188.5]);
                expect(strict).toEqual([13.5, 34.5, 67.5, 97.5, 121.5, 158.5]);

                for (let i = 0; i < strict.length; i++)
                    expect(strict[i]).toBeLessThan(lenient[i]);
            });

            it("A faster rate widens the windows", () => {
                expect(windows({speedChange: 1.5})).toEqual([29.5, 73.5, 123.5, 168.5, 204.5, 259.5]);
            });

            it("A slower rate widens them too", () => {
                expect(windows({speedChange: 0.75})).toEqual([14.5, 36.5, 61.5, 84.5, 102.5, 129.5]);
            });

            it("Hard rock tightens the windows directly", () => {
                expect(windows({difficultyMultiplier: 1.4})).toEqual([13.5, 35.5, 58.5, 80.5, 97.5, 123.5]);
            });

            it("Easy widens them directly", () => {
                expect(windows({difficultyMultiplier: 1 / 1.4})).toEqual([27.5, 68.5, 114.5, 156.5, 190.5, 242.5]);
            });

            it("The classic mod replaces the whole table", () => {
                expect(windows({classicMod: true})).toEqual([16.5, 49.5, 82.5, 112.5, 136.5, 173.5]);
                expect(windows({od: 8, classicMod: true})).toEqual([16.5, 40.5, 73.5, 103.5, 127.5, 164.5]);
            });

            it("A converted beatmap has only two classic tables", () => {
                const lenient = windows({od: 4, classicMod: true, isConvert: true});
                expect(lenient).toEqual([16.5, 47.5, 77.5, 97.5, 121.5, 158.5]);

                const strict = windows({od: 5, classicMod: true, isConvert: true});
                expect(strict).toEqual([16.5, 34.5, 67.5, 97.5, 121.5, 158.5]);

                expect(windows({od: 0, classicMod: true, isConvert: true})).toEqual(lenient);
                expect(windows({od: 10, classicMod: true, isConvert: true})).toEqual(strict);
            });

            it("The classic threshold rounds a half to the even number", () => {
                expect(windows({od: 4.5, classicMod: true, isConvert: true}))
                    .toEqual(windows({od: 4, classicMod: true, isConvert: true}));

                expect(windows({od: 4.6, classicMod: true, isConvert: true}))
                    .toEqual(windows({od: 5, classicMod: true, isConvert: true}));
            });

            it("The second scoring version undoes the classic table", () => {
                expect(windows({classicMod: true, scoreV2Mod: true})).toEqual(windows());
            });

            it("Only the six mania judgements are awarded", () => {
                const hitWindows = new ManiaHitWindows();

                expect(RESULTS.every(r => hitWindows.isHitResultAllowed(r))).toBeTruthy();
                expect(hitWindows.isHitResultAllowed(HitResult.LargeTickHit)).toBeFalsy();
                expect(hitWindows.isHitResultAllowed(HitResult.SmallBonus)).toBeFalsy();
            });

            it.each([
                {id: "NM", mod: undefined, expected: 49.5},
                {id: "DT", mod: ManiaModDoubleTime, expected: 73.5},
                {id: "HT", mod: ManiaModHalfTime, expected: 36.5},
                {id: "HR", mod: ManiaModHardRock, expected: 35.5},
                {id: "EZ", mod: ManiaModEasy, expected: 68.5}
            ])("A mod reaches the notes of beatmap ($id)", ({mod, expected}) => {
                const {playableBeatmap} = convert(
                    decodeMania(notesIn(4, undefined, 0, 1), 4, 5),
                    mod !== undefined ? [new mod()] : []
                );

                expect(playableBeatmap.hitObjects[0].hitWindows?.windowFor(HitResult.Great)).toEqual(expected);
            });

            it.each([
                {id: "NM", mod: undefined, expected: 49.5},
                {id: "DT", mod: ManiaModDoubleTime, expected: 73.5},
                {id: "HR", mod: ManiaModHardRock, expected: 35.5}
            ])("A mod reaches both ends of a hold ($id)", ({mod, expected}) => {
                const {playableBeatmap} = convert(
                    decodeMania(holdNote(1, 1000, 2000, 4), 4, 5),
                    mod !== undefined ? [new mod()] : []
                );
                const held = playableBeatmap.hitObjects[0] as HoldNote;

                expect(held).toBeInstanceOf(HoldNote);
                expect(held.head?.hitWindows?.windowFor(HitResult.Great)).toEqual(expected);
                expect(held.tail?.hitWindows?.windowFor(HitResult.Great)).toEqual(expected);
            });
        });
    });
});