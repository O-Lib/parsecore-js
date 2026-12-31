import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {describe, expect, it} from "vitest";
import {Beatmap, Difficulty, Performance} from "../src";
import {
    readBeatmapFile,
    readBeatmapFileSync,
    writeBeatmapFile,
    writeBeatmapFileSync
} from "../src/node";
import {approximate, beatmapPath, loadBeatmap} from "./TestUtils";

describe("Public API (Beatmap, Difficulty, Performance, Node)", () => {
    const osuMap = loadBeatmap("Kotera Kanako - Ashita e no Kodou (Spring Roll) [Insane].osu");
    const taikoMap = loadBeatmap("wa. vs celas - Vajuranda (Lundlerol) [Oni].osu");
    const catchMap = loadBeatmap("Kraster - Remember History (Short Ver.) (Serval) [CTB Lunatic].osu");
    const maniaMap = loadBeatmap("nayuta - Toki wo Kizamu Uta (Hanyuu) [7K MX].osu");

    it("reuses a single Performance instance for multiple scores across all 4 modes", () => {
        for (const map of [osuMap, taikoMap, catchMap, maniaMap]) {
            const diff = new Difficulty({mods: "DT"}).calculate(map);
            const perf = new Performance(diff);

            const ss = perf.calculate();
            const withMiss = perf.calculate({misses: 5});

            expect(perf.difficulty).toBe(diff);
            expect(ss.mode).toBe(map.mode);
            expect(ss.pp).toBeGreaterThan(withMiss.pp);
        }
    });

    it("supports explicit mode conversion via Difficulty({mode})", () => {
        const taikoConvert = new Difficulty({mode: "taiko", mods: "DT"}).calculate(osuMap);
        const catchConvert = new Difficulty({mode: "catch", mods: "HR"}).calculate(osuMap);
        const maniaConvert = new Difficulty({mode: "mania", mods: "4K"}).calculate(osuMap);

        expect(taikoConvert.mode).toBe("taiko");
        expect(taikoConvert.isConvert).toBe(true);
        expect(taikoConvert.starRating).toBeGreaterThan(0);

        expect(catchConvert.mode).toBe("catch");
        expect(catchConvert.starRating).toBeGreaterThan(0);

        expect(maniaConvert.mode).toBe("mania");
        expect(maniaConvert.totalColumns).toBe(4);
        expect(maniaConvert.isConvert).toBe(true);
    });

    it("computes non-empty strains for all 4 modes", () => {
        const osuStrains = new Difficulty({mods: "FL", mode: "osu"}).strains(osuMap);
        expect(osuStrains.aim.length).toBeGreaterThan(0);
        expect(osuStrains.speed.length).toBeGreaterThan(0);
        expect(osuStrains.reading.length).toBeGreaterThan(0);
        expect(osuStrains.flashlight?.length).toBeGreaterThan(0);

        const taikoStrains = new Difficulty({mode: "taiko"}).strains(taikoMap);
        expect(taikoStrains.rhythm.length).toBeGreaterThan(0);
        expect(taikoStrains.stamina.length).toBeGreaterThan(0);

        const catchStrains = new Difficulty({mode: "catch"}).strains(catchMap);
        expect(catchStrains.sectionLength).toBe(750);
        expect(catchStrains.movement.length).toBeGreaterThan(0);

        const maniaStrains = new Difficulty({mode: "mania"}).strains(maniaMap);
        expect(maniaStrains.strain.length).toBeGreaterThan(0);
    });

    it("matches full difficulty & performance on the last gradual step across all 4 modes", () => {
        for (const map of [osuMap, taikoMap, catchMap, maniaMap]) {
            const calc = new Difficulty({mods: "DT"});
            const fullDiff = calc.calculate(map);
            const fullPerf = new Performance(fullDiff).calculate();

            const gradualDiff = calc.gradual(map);
            let lastDiff = gradualDiff.next();
            let cur = gradualDiff.next();
            while (cur !== undefined) {
                lastDiff = cur;
                cur = gradualDiff.next();
            }

            expect(lastDiff).toBeDefined();
            expect(lastDiff!.starRating).toBe(fullDiff.starRating);
            expect(lastDiff!.maxCombo).toBe(fullDiff.maxCombo);

            const gradualPerf = calc.gradualPerformance(map);
            const lastPerf = gradualPerf.nth(gradualPerf.totalObjects - 1);
            expect(lastPerf).toBeDefined();
            expect(lastPerf!.pp).toBe(fullPerf.pp);
        }
    });

    it("supports ifFC simulation across all 4 modes", () => {
        const osuDiff = new Difficulty({mode: "osu"}).calculate(osuMap);
        const osuPerf = new Performance(osuDiff);
        const osuMiss = osuPerf.calculate({n100: 10, misses: 3, maxCombo: 300});
        const osuIfFc = osuPerf.calculate({n100: 10, misses: 3, maxCombo: 300, ifFC: true});
        const osuRealFc = osuPerf.calculate({n100: 10, misses: 0, maxCombo: osuDiff.maxCombo});
        expect(osuIfFc.pp).toBeGreaterThan(osuMiss.pp);
        expect(osuIfFc.pp).toEqual(approximate(osuRealFc.pp));

        const taikoDiff = new Difficulty({mode: "taiko"}).calculate(taikoMap);
        const taikoPerf = new Performance(taikoDiff);
        const taikoIfFc = taikoPerf.calculate({n100: 5, misses: 2, ifFC: true});
        const taikoRealFc = taikoPerf.calculate({n100: 5, misses: 0});
        expect(taikoIfFc.pp).toBe(taikoRealFc.pp);

        const catchDiff = new Difficulty({mode: "catch"}).calculate(catchMap);
        const catchPerf = new Performance(catchDiff);
        const catchIfFc = catchPerf.calculate({maxCombo: 200, misses: 4, ifFC: true});
        const catchRealFc = catchPerf.calculate({maxCombo: catchDiff.maxCombo, misses: 0});
        expect(catchIfFc.pp).toBe(catchRealFc.pp);

        const maniaDiff = new Difficulty({mode: "mania"}).calculate(maniaMap);
        const maniaPerf = new Performance(maniaDiff);
        const maniaIfFc = maniaPerf.calculate({n300: 50, misses: 5, ifFC: true});
        const maniaRealFc = maniaPerf.calculate({n300: 50, misses: 0});
        expect(maniaIfFc.pp).toBe(maniaRealFc.pp);
    });

    it("reads and writes beatmaps through the Node entrypoint", async () => {
        const srcPath = beatmapPath("wa. vs celas - Vajuranda (Lundlerol) [Oni].osu");
        const syncMap = readBeatmapFileSync(srcPath, "full");
        const asyncMap = await readBeatmapFile(srcPath, "full");

        expect(syncMap.metadata?.title).toBe(asyncMap.metadata?.title);
        expect(syncMap.objects.length).toBe(asyncMap.objects.length);

        const tmp = mkdtempSync(join(tmpdir(), "parsecore-js-test-"));
        try {
            const p1 = join(tmp, "sync.osu");
            const p2 = join(tmp, "async.osu");

            writeBeatmapFileSync(p1, syncMap);
            await writeBeatmapFile(p2, asyncMap);

            const reloaded1 = readBeatmapFileSync(p1, "fast");
            const reloaded2 = await readBeatmapFile(p2, "fast");

            const d0 = new Difficulty().calculate(syncMap);
            expect(new Difficulty().calculate(reloaded1).starRating).toBe(d0.starRating);
            expect(new Difficulty().calculate(reloaded2).starRating).toBe(d0.starRating);
        } finally {
            rmSync(tmp, {recursive: true, force: true});
        }
    });

    it("treats negative misses as zero across all 4 modes", () => {
        for (const map of [osuMap, taikoMap, catchMap, maniaMap]) {
            const perf = new Performance(new Difficulty().calculate(map));
            expect(perf.calculate({misses: -3}).pp).toBe(perf.calculate({misses: 0}).pp);
        }
    });

    it("rejects or finishes maps that are built to keep a server busy", () => {
        const build = (object: string) => new Beatmap([
            "osu file format v14",
            "[General]",
            "Mode: 0",
            "[Difficulty]",
            "SliderMultiplier:0.4",
            "SliderTickRate:8",
            "[TimingPoints]",
            "0,500,4,2,0,60,1,0",
            "[HitObjects]",
            object
        ].join("\n"), "fast");

        const endlessSlider = build("0,0,0,2,0,L|100:0,9000,100000");
        expect(() => new Difficulty({mode: "osu"}).calculate(endlessSlider)).toThrow(RangeError);
        expect(() => new Difficulty({mode: "catch"}).calculate(endlessSlider)).toThrow(RangeError);

        const endlessSpinner = build("256,192,0,12,0,2000000000");
        expect(() => new Difficulty({mode: "catch"}).calculate(endlessSpinner)).toThrow(RangeError);

        const subUlpSpinner = build("256,192,70000,12,0,70000.003");
        expect(new Difficulty({mode: "catch"}).calculate(subUlpSpinner).starRating).toBe(0);
    });

    it("accepts BeatmapData directly in Beatmap constructor", () => {
        const wrapped = new Beatmap(osuMap.data, "fast");
        expect(wrapped.data).toBe(osuMap.data);
        expect(wrapped.mode).toBe("osu");
    });
});
