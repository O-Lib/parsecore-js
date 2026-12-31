import {describe, expect, it} from "vitest";
import {Beatmap, Difficulty, Performance} from "../src";
import {resolveMods} from "../src/core/mods";
import {prepareCatchStage} from "../src/modes/catch/prepare";
import {processCatchStage} from "../src/modes/catch/processor";
import {approximate, loadBeatmap, loadGolden} from "./TestUtils";

const golden = loadGolden();

describe(`osu!catch (vs osu! C# ${golden.osuBuild})`, () => {
    describe("Golden parity against osu! C#", () => {
        it.each(
            golden.catch.map(c => ({
                ...c,
                id: `${c.map.split(" - ")[0]} [${c.label}]`
            }))
        )("matches all difficulty and performance attributes for $id", c => {
            const map = loadBeatmap(c.map, "fast");
            const diff = new Difficulty({mode: "catch", mods: c.mods}).calculate(map);
            const perf = new Performance(diff).calculate(c.score);

            const ed = c.difficulty;
            expect(diff.maxCombo).toBe(ed.maxCombo);
            expect(diff.fruitCount).toBe(ed.fruitCount);
            expect(diff.dropletCount).toBe(ed.dropletCount);
            expect(diff.tinyDropletCount).toBe(ed.tinyDropletCount);
            expect(diff.starRating).toEqual(approximate(ed.starRating));

            expect(perf.pp).toEqual(approximate(c.performance.pp));
        });
    });

    describe("Behavior & edge cases", () => {
        const makeCatch = (objects: string, cs = 4) =>
            new Beatmap(
                [
                    "osu file format v14",
                    "[General]\nMode: 2",
                    `[Difficulty]\nCircleSize:${cs}\nApproachRate:9\nOverallDifficulty:7\nSliderMultiplier:1\nSliderTickRate:1`,
                    "[TimingPoints]\n0,500,4,2,0,60,1,0",
                    "[HitObjects]",
                    objects
                ].join("\n"),
                "fast"
            );

        it("rates an empty beatmap at 0 stars and 0 pp", () => {
            const empty = makeCatch("");
            const diff = new Difficulty({mode: "catch"}).calculate(empty);
            const perf = new Performance(diff).calculate();

            expect(diff.starRating).toBe(0);
            expect(diff.maxCombo).toBe(0);
            expect(perf.pp).toBe(0);
        });

        it("detects hyperdashes on unreachable jumps and leaves reachable jumps normal", () => {
            const mods = resolveMods(undefined, "catch");

            const reachable = processCatchStage(
                prepareCatchStage(makeCatch("200,192,1000,1,0\n240,192,1500,1,0").data, mods),
                mods
            );
            expect(Array.from(reachable.hyperDash)).toEqual([0, 0]);
            expect(reachable.distanceToHyperDash[0]).toBeGreaterThan(0);

            const unreachable = processCatchStage(
                prepareCatchStage(makeCatch("0,192,1000,1,0\n512,192,1100,1,0").data, mods),
                mods
            );
            expect(Array.from(unreachable.hyperDash)).toEqual([1, 0]);
            expect(unreachable.distanceToHyperDash[0]).toBe(0);
        });

        it("applies Hard Rock offsets when DA sets hardRockOffsets: true", () => {
            const map = loadBeatmap("Kraster - Remember History (Short Ver.) (Serval) [CTB Lunatic].osu");
            const withoutHro = new Difficulty({
                mode: "catch",
                mods: [{acronym: "DA", cs: 5.2, ar: 9.3, hp: 6, hardRockOffsets: false}]
            }).calculate(map);
            const withHro = new Difficulty({
                mode: "catch",
                mods: [{acronym: "DA", cs: 5.2, ar: 9.3, hp: 6, hardRockOffsets: true}]
            }).calculate(map);

            expect(withHro.starRating).not.toBe(withoutHro.starRating);
        });
    });
});
