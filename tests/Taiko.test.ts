import {describe, expect, it} from "vitest";
import {Beatmap, Difficulty, Performance} from "../src";
import {resolveMods} from "../src/core/mods";
import {prepareTaikoBeatmap} from "../src/modes/taiko/prepare";
import {TaikoObjectKind} from "../src/modes/taiko/types";
import {approximate, loadBeatmap, loadGolden} from "./TestUtils";

const golden = loadGolden();

describe(`osu!taiko (vs osu! C# ${golden.osuBuild})`, () => {
    describe("Golden parity against osu! C#", () => {
        it.each(
            golden.taiko.map(c => ({
                ...c,
                id: `${c.map.split(" - ")[0]} [${c.label}]`
            }))
        )("matches all difficulty and performance attributes for $id", c => {
            const map = loadBeatmap(c.map, "fast");
            const diff = new Difficulty({mode: "taiko", mods: c.mods}).calculate(map);
            const perf = new Performance(diff).calculate(c.score);

            const ed = c.difficulty;
            expect(diff.maxCombo).toBe(ed.maxCombo);
            expect(diff.starRating).toEqual(approximate(ed.starRating));
            expect(diff.mechanicalDifficulty).toEqual(approximate(ed.mechanicalDifficulty));
            expect(diff.rhythmDifficulty).toEqual(approximate(ed.rhythmDifficulty));
            expect(diff.readingDifficulty).toEqual(approximate(ed.readingDifficulty));
            expect(diff.colourDifficulty).toEqual(approximate(ed.colourDifficulty));
            expect(diff.staminaDifficulty).toEqual(approximate(ed.staminaDifficulty));
            expect(diff.monoStaminaFactor).toEqual(approximate(ed.monoStaminaFactor));
            expect(diff.consistencyFactor).toEqual(approximate(ed.consistencyFactor));
            expect(diff.staminaTopStrains).toEqual(approximate(ed.staminaTopStrains));

            const ep = c.performance;
            expect(perf.pp).toEqual(approximate(ep.pp));
            expect(perf.difficulty).toEqual(approximate(ep.difficulty));
            expect(perf.accuracy).toEqual(approximate(ep.accuracy));

            if (ep.estimatedUnstableRate !== undefined)
                expect(perf.estimatedUnstableRate).toEqual(approximate(ep.estimatedUnstableRate));
            else
                expect(perf.estimatedUnstableRate).toBeUndefined();
        });
    });

    describe("Behavior & edge cases", () => {
        const makeMap = (mode: number, objects: string) =>
            new Beatmap(
                [
                    "osu file format v14",
                    `[General]\nMode: ${mode}`,
                    "[Difficulty]\nCircleSize:4\nApproachRate:9\nOverallDifficulty:8\nSliderMultiplier:1.4\nSliderTickRate:1",
                    "[TimingPoints]\n0,500,4,2,0,60,1,0",
                    "[HitObjects]",
                    objects
                ].join("\n"),
                "fast"
            );

        it("rates an empty beatmap at 0 stars and 0 pp", () => {
            const empty = makeMap(1, "");
            const diff = new Difficulty({mode: "taiko"}).calculate(empty);
            const perf = new Performance(diff).calculate();

            expect(diff.starRating).toBe(0);
            expect(diff.maxCombo).toBe(0);
            expect(perf.pp).toBe(0);
        });

        it("keeps short sliders as drumrolls in native taiko but drums them out in osu converts", () => {
            const nativeTaiko = prepareTaikoBeatmap(
                makeMap(1, "200,200,2000,2,0,L|220:200,1,20").data,
                resolveMods(undefined, "taiko")
            ).map;
            expect(nativeTaiko.count).toBe(1);
            expect(nativeTaiko.kind[0]).toBe(TaikoObjectKind.DrumRoll);

            const osuConvert = prepareTaikoBeatmap(
                makeMap(0, "200,200,2000,2,0,L|220:200,1,20").data,
                resolveMods(undefined, "taiko")
            ).map;
            expect(osuConvert.count).toBeGreaterThan(1);
            for (let i = 0; i < osuConvert.count; i++)
                expect(osuConvert.kind[i]).toBe(TaikoObjectKind.Hit);
        });

        it("collapses simultaneous mania notes into a single taiko hit", () => {
            const converted = prepareTaikoBeatmap(
                makeMap(3, "64,192,1000,1,0\n192,192,1000,1,0\n320,192,2000,1,0").data,
                resolveMods(undefined, "taiko")
            ).map;

            expect(converted.count).toBe(2);
            expect(Array.from(converted.startTime)).toEqual([1000, 2000]);
        });
    });
});
