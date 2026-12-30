import {describe, expect, it} from "vitest";
import {Beatmap, Difficulty, Performance} from "../src";
import {approximate, loadBeatmap, loadGolden} from "./TestUtils";

const golden = loadGolden();

describe(`osu!mania (vs osu! C# ${golden.osuBuild})`, () => {
    describe("Golden parity against osu! C#", () => {
        it.each(
            golden.mania.map(c => ({
                ...c,
                id: `${c.map.split(" - ")[0]} [${c.label}]`
            }))
        )("matches all difficulty and performance attributes for $id", c => {
            const map = loadBeatmap(c.map, "fast");
            const diff = new Difficulty({mode: "mania", mods: c.mods}).calculate(map);
            const perf = new Performance(diff).calculate(c.score);

            const ed = c.difficulty;
            expect(diff.maxCombo).toBe(ed.maxCombo);
            expect(diff.totalColumns).toBe(ed.totalColumns);
            expect(diff.noteCount).toBe(ed.noteCount);
            expect(diff.holdCount).toBe(ed.holdCount);
            expect(diff.starRating).toEqual(approximate(ed.starRating));

            const ep = c.performance;
            expect(perf.pp).toEqual(approximate(ep.pp));
            expect(perf.difficulty).toEqual(approximate(ep.difficulty));
        });
    });

    describe("Behavior & edge cases", () => {
        const makeMania = (objects: string, keys = 4) =>
            new Beatmap(
                [
                    "osu file format v14",
                    "[General]\nMode: 3",
                    `[Difficulty]\nHPDrainRate:5\nCircleSize:${keys}\nApproachRate:5\nOverallDifficulty:7\nSliderMultiplier:1.4\nSliderTickRate:1`,
                    "[TimingPoints]\n0,500,4,2,0,60,1,0",
                    "[HitObjects]",
                    objects
                ].join("\n"),
                "fast"
            );

        const colX = (col: number, keys = 4) => (((col + 0.5) * 512) / keys) | 0;

        it("rates an empty beatmap at 0 stars and 0 pp", () => {
            const empty = makeMania("");
            const diff = new Difficulty({mode: "mania"}).calculate(empty);
            const perf = new Performance(diff).calculate();

            expect(diff.starRating).toBe(0);
            expect(diff.maxCombo).toBe(0);
            expect(perf.pp).toBe(0);
        });

        it("awards hold combo as 1 + floor(duration / 100)", () => {
            const map = makeMania(`${colX(0)},192,1000,128,0,1550:0:0:0:0:`);
            const diff = new Difficulty({mode: "mania"}).calculate(map);

            expect(diff.holdCount).toBe(1);
            expect(diff.maxCombo).toBe(6);
        });

        it("reproduces .NET unstable introsort chord ordering effects", () => {
            const cases: {order: number[]; sr: number}[] = [
                {order: [0, 1, 2, 3], sr: 0.19737090736447316},
                {order: [3, 2, 1, 0], sr: 0.19737090736447316},
                {order: [2, 0, 3, 1], sr: 0.19737090736447316},
                {order: [1, 3, 0, 2], sr: 0.1880664506889972}
            ];

            for (const {order, sr} of cases) {
                const lines = [
                    ...order.map(c => `${colX(c)},192,1000,1,0`),
                    `${colX(0)},192,1600,1,0`
                ].join("\n");

                const diff = new Difficulty({mode: "mania"}).calculate(makeMania(lines));
                expect(diff.starRating).toEqual(approximate(sr));
            }
        });

        it("awards 0 pp below 80% accuracy, values n320 above n300, and halves pp on EZ", () => {
            const lines = [0, 1, 2, 3].map((c, i) => `${colX(c)},192,${1000 + i * 200},1,0`).join("\n");
            const map = makeMania(lines);
            const diff = new Difficulty({mode: "mania"}).calculate(map);
            const perf = new Performance(diff);

            const poor = perf.calculate({n320: 0, n300: 0, n200: 0, n100: 0, n50: 4, misses: 0});
            expect(poor.pp).toBe(0);

            const all320 = perf.calculate({n320: 4});
            const all300 = perf.calculate({n320: 0, n300: 4});
            expect(all320.pp).toBeGreaterThan(all300.pp);

            const ezDiff = new Difficulty({mods: "EZ", mode: "mania"}).calculate(map);
            const ez = new Performance(ezDiff).calculate();
            expect(ez.pp).toEqual(approximate(all320.pp * 0.5));
        });

        it("keeps notes at the end of the int32 range in order", () => {
            const build = (version: number, mode: number, objects: string[]) => new Beatmap([
                `osu file format v${version}`,
                `[General]\nMode: ${mode}`,
                "[Difficulty]\nHPDrainRate:5\nCircleSize:4\nApproachRate:5\nOverallDifficulty:5\nSliderMultiplier:1.4\nSliderTickRate:1",
                "[TimingPoints]\n0,500,4,2,0,60,1,0",
                "[HitObjects]",
                ...objects
            ].join("\n"), "fast");

            // Versions before 5 move every note by 24 ms, which puts the last one past the limit.
            const notes = ["416,272,2590,1,0", "224,272,2147483647,5,0"];
            for (const mode of [0, 3]) {
                const early = new Difficulty({mode: "mania"}).calculate(build(4, mode, notes));
                const current = new Difficulty({mode: "mania"}).calculate(build(14, mode, notes));
                expect(early.starRating).toBeGreaterThan(0);
                expect(early.starRating).toEqual(approximate(current.starRating));
            }

            const slider = build(14, 0, ["416,272,2590,1,0", "0,0,2147483147,2,0,L|100:0,4,100"]);
            const converted = new Difficulty({mode: "mania"}).calculate(slider);
            expect(Number.isFinite(converted.starRating)).toBe(true);
            expect(converted.maxCombo).toBeGreaterThan(0);
        });

        it("ignores key mods and DS on native mania beatmaps", () => {
            const map = loadBeatmap("fripSide - only my railgun (TV Size) (DJPop) [4K NM].osu");
            const diff = new Difficulty({mode: "mania", mods: "7KDS"}).calculate(map);

            expect(diff.totalColumns).toBe(4);
            expect(diff.isConvert).toBe(false);
        });
    });
});
