import {describe, expect, it} from "vitest";
import {Beatmap, Difficulty, Performance} from "../src";
import {resolveMods} from "../src/core/mods";
import {prepareOsuBeatmap} from "../src/modes/osu/prepare";
import {OsuObjectKind} from "../src/modes/osu/types";
import {approximate, loadBeatmap, loadGolden} from "./TestUtils";

const golden = loadGolden();

describe(`osu!standard (vs osu! C# ${golden.osuBuild})`, () => {
    describe("Golden parity against osu! C#", () => {
        it.each(
            golden.osu.map(c => ({
                ...c,
                id: `${c.map.split(" - ")[0]} [${c.label}]`
            }))
        )("matches all difficulty and performance attributes for $id", c => {
            const map = loadBeatmap(c.map, "fast");
            const diff = new Difficulty({mode: "osu", mods: c.mods}).calculate(map);
            const perf = new Performance(diff).calculate(c.score);

            const ed = c.difficulty;
            expect(diff.maxCombo).toBe(ed.maxCombo);
            expect(diff.legacyScoreBaseMultiplier).toBe(ed.legacyScoreBaseMultiplier);
            expect(diff.maximumLegacyComboScore).toBe(ed.maximumLegacyComboScore);

            expect(diff.starRating).toEqual(approximate(ed.starRating));
            expect(diff.aimDifficulty).toEqual(approximate(ed.aimDifficulty));
            expect(diff.aimDifficultSliderCount).toEqual(approximate(ed.aimDifficultSliderCount));
            expect(diff.speedDifficulty).toEqual(approximate(ed.speedDifficulty));
            expect(diff.speedNoteCount).toEqual(approximate(ed.speedNoteCount));
            expect(diff.readingDifficulty).toEqual(approximate(ed.readingDifficulty));
            expect(diff.sliderFactor).toEqual(approximate(ed.sliderFactor));
            expect(diff.aimTopWeightedSliderFactor).toEqual(approximate(ed.aimTopWeightedSliderFactor));
            expect(diff.speedTopWeightedSliderFactor).toEqual(approximate(ed.speedTopWeightedSliderFactor));
            expect(diff.aimDifficultStrainCount).toEqual(approximate(ed.aimDifficultStrainCount));
            expect(diff.speedDifficultStrainCount).toEqual(approximate(ed.speedDifficultStrainCount));
            expect(diff.readingDifficultNoteCount).toEqual(approximate(ed.readingDifficultNoteCount));
            expect(diff.nestedScorePerObject).toEqual(approximate(ed.nestedScorePerObject));

            if (ed.flashlightDifficulty !== undefined)
                expect(diff.flashlightDifficulty).toEqual(approximate(ed.flashlightDifficulty));
            else
                expect(diff.flashlightDifficulty).toBeUndefined();

            const ep = c.performance;
            expect(perf.pp).toEqual(approximate(ep.pp));
            expect(perf.aim).toEqual(approximate(ep.aim));
            expect(perf.speed).toEqual(approximate(ep.speed));
            expect(perf.accuracy).toEqual(approximate(ep.accuracy));
            expect(perf.flashlight).toEqual(approximate(ep.flashlight));
            expect(perf.reading).toEqual(approximate(ep.reading));
            expect(perf.effectiveMissCount).toEqual(approximate(ep.effectiveMissCount));
            expect(perf.comboBasedEstimatedMissCount).toEqual(approximate(ep.comboBasedEstimatedMissCount));
            expect(perf.aimEstimatedSliderBreaks).toEqual(approximate(ep.aimEstimatedSliderBreaks));
            expect(perf.speedEstimatedSliderBreaks).toEqual(approximate(ep.speedEstimatedSliderBreaks));

            if (ep.speedDeviation !== undefined)
                expect(perf.speedDeviation).toEqual(approximate(ep.speedDeviation));
            else
                expect(perf.speedDeviation).toBeUndefined();

            if (ep.scoreBasedEstimatedMissCount !== undefined)
                expect(perf.scoreBasedEstimatedMissCount).toEqual(
                    approximate(ep.scoreBasedEstimatedMissCount)
                );
            else
                expect(perf.scoreBasedEstimatedMissCount).toBeUndefined();
        });
    });

    describe("Behavior & edge cases", () => {
        it("rates an empty beatmap at 0 stars and 0 pp", () => {
            const empty = new Beatmap("osu file format v14\n[General]\nMode: 0\n[HitObjects]", "fast");
            const diff = new Difficulty({mode: "osu"}).calculate(empty);
            const perf = new Performance(diff).calculate();

            expect(diff.starRating).toBe(0);
            expect(diff.maxCombo).toBe(0);
            expect(perf.pp).toBe(0);
        });

        it("converts mania hold notes into spinners and never stacks spinners", () => {
            const text = [
                "osu file format v5",
                "[General]",
                "Mode: 3",
                "StackLeniency: 0.7",
                "[Difficulty]",
                "CircleSize:5",
                "ApproachRate:9",
                "OverallDifficulty:8",
                "SliderMultiplier:1.4",
                "SliderTickRate:1",
                "[TimingPoints]",
                "0,500,4,2,0,60,1,0",
                "[HitObjects]",
                ...Array.from({length: 6}, (_, i) => `256,192,${1000 + i * 50},1,0`),
                "256,192,1400,128,0,2200:0:0:0:0:"
            ].join("\n");

            const beatmap = new Beatmap(text, "fast");
            const {map} = prepareOsuBeatmap(beatmap.data, resolveMods(undefined, "osu"));

            expect(map.kind[6]).toBe(OsuObjectKind.Spinner);
            expect(map.endTime[6]).toBe(2200);
            expect(map.stackHeight[6]).toBe(0);

            let anyStacked = false;
            for (let i = 0; i < 6; i++) {
                if (map.stackHeight[i] !== 0)
                    anyStacked = true;
            }
            expect(anyStacked).toBe(true);
        });

        it("awards zero aim pp with Autopilot and zero speed/acc pp with Relax", () => {
            const map = loadBeatmap("Kotera Kanako - Ashita e no Kodou (Spring Roll) [Insane].osu");
            const ap = new Performance(new Difficulty({mods: "AP", mode: "osu"}).calculate(map)).calculate();
            const rx = new Performance(new Difficulty({mods: "RX", mode: "osu"}).calculate(map)).calculate();

            expect(ap.aim).toBe(0);
            expect(ap.speed).toBeGreaterThan(0);
            expect(rx.speed).toBe(0);
            expect(rx.accuracy).toBe(0);
            expect(rx.aim).toBeGreaterThan(0);
        });
    });
});
