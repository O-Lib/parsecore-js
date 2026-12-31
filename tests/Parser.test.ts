import {readFileSync} from "node:fs";
import {basename} from "node:path";
import {describe, expect, it} from "vitest";
import {Beatmap, CurveType, Difficulty, SoundFlag} from "../src";
import {beatmapFiles, loadBeatmap} from "./TestUtils";

const files = beatmapFiles();

function rawHitObjectLines(path: string): string[] {
    const lines = readFileSync(path, "utf-8")
        .replace(/^\uFEFF/, "")
        .split(/\r\n|\r|\n/);

    const start = lines.findIndex(l => l.trim() === "[HitObjects]");
    if (start === -1)
        return [];

    return lines.slice(start + 1).filter(l => l.trim() !== "" && !l.trimStart().startsWith("//"));
}

describe("Parser & Encoder", () => {
    describe("Decoder", () => {
        it("discovers test beatmap fixtures", () => {
            expect(files.length).toBeGreaterThan(0);
        });

        it.each(files.map(f => [basename(f), f]))(
            "%s decodes cleanly in fast mode and preserves object count & time order",
            (name, path) => {
                const raw = readFileSync(path, "utf-8");
                const beatmap = new Beatmap(raw, "fast");

                expect(beatmap.detail).toBe("fast");
                expect(beatmap.objects.length, `${name} decoded to no objects`).toBe(
                    rawHitObjectLines(path).length
                );

                for (let i = 1; i < beatmap.objects.length; i++)
                    expect(beatmap.objects[i].startTime).toBeGreaterThanOrEqual(
                        beatmap.objects[i - 1].startTime
                    );
            }
        );

        it("skips metadata, editor, and palette in fast mode and populates them in full mode", () => {
            const name = "Kotera Kanako - Ashita e no Kodou (Spring Roll) [Insane].osu";
            const fast = loadBeatmap(name, "fast");
            const full = loadBeatmap(name, "full");

            expect(fast.metadata).toBeUndefined();
            expect(fast.editor).toBeUndefined();
            expect(fast.palette).toBeUndefined();

            expect(full.metadata?.title).toBe("Ashita e no Kodou");
            expect(full.metadata?.artist).toBe("Kotera Kanako");
            expect(full.metadata?.creator).toBe("Spring Roll");
            expect(full.metadata?.version).toBe("Insane");
            expect(full.objects.length).toBe(fast.objects.length);
        });

        it("falls back ApproachRate to OverallDifficulty when omitted", () => {
            const beatmap = new Beatmap(
                [
                    "osu file format v14",
                    "[Difficulty]",
                    "OverallDifficulty:7",
                    "[HitObjects]",
                    "256,192,1000,1,0"
                ].join("\n"),
                "fast"
            );

            expect(beatmap.difficulty.ar).toBe(7);
        });

        it("keeps explicit ApproachRate when specified", () => {
            const beatmap = new Beatmap(
                [
                    "osu file format v14",
                    "[Difficulty]",
                    "ApproachRate:9",
                    "OverallDifficulty:7",
                    "[HitObjects]",
                    "256,192,1000,1,0"
                ].join("\n"),
                "fast"
            );

            expect(beatmap.difficulty.ar).toBe(9);
        });

        it("applies +24 ms timing offset for early format versions (< v5)", () => {
            const early = new Beatmap("osu file format v4\n[HitObjects]\n256,192,1000,1,0", "fast");
            const modern = new Beatmap(
                "osu file format v14\n[HitObjects]\n256,192,1000,1,0",
                "fast"
            );

            expect(early.formatVersion).toBe(4);
            expect(early.objects[0].startTime).toBe(1024);
            expect(modern.objects[0].startTime).toBe(1000);
        });

        it("limits the beat length and slider velocity like the game", () => {
            const rate = (timing: string, mode: "osu" | "catch" | "mania") => {
                const beatmap = new Beatmap([
                    "osu file format v5",
                    "[TimingPoints]",
                    timing,
                    "[HitObjects]",
                    "184,256,74502,2,2,B|344:256,1,140",
                    "432,256,75391,2,2,B|440:120|296:40,1,210",
                    "288,72,76279,5,2"
                ].join("\n"), "fast");
                const {starRating, maxCombo} = new Difficulty({mode}).calculate(beatmap);
                return {starRating, maxCombo};
            };

            for (const mode of ["osu", "catch", "mania"] as const) {
                // A negative length on a red line sets the slider velocity as well.
                expect(rate("0,-10021", mode)).toEqual(rate("0,6\n0,-1000,4,2,0,100,0", mode));
                expect(rate("0,500000", mode)).toEqual(rate("0,60000", mode));
                expect(rate("0,-9.9,4,2,0,100,0", mode)).toEqual(rate("0,-10,4,2,0,100,0", mode));
                expect(rate("0,-1000000,4,2,0,100,0", mode)).toEqual(rate("0,-1000,4,2,0,100,0", mode));
                expect(rate("0,-10021", mode).maxCombo).toBeGreaterThan(0);
            }
        });

        it("parses circles, sliders, spinners, and mania holds with sound flags", () => {
            const beatmap = new Beatmap(
                [
                    "osu file format v14",
                    "[General]",
                    "Mode: 0",
                    "[TimingPoints]",
                    "0,500,4,2,0,60,1,0",
                    "[HitObjects]",
                    "100,100,1000,1,2",
                    "200,150,2000,2,4,L|300:150,2,100,2|8|4,0:0|0:0|0:0",
                    "256,192,4000,12,6,5500",
                    "64,192,6000,128,8,7200:0:0:0:0:"
                ].join("\n"),
                "fast"
            );

            expect(beatmap.objects).toHaveLength(4);

            const circle = beatmap.objects[0];
            expect(circle.kind).toBe("circle");
            expect(circle.soundFlags).toBe(SoundFlag.Whistle);

            const slider = beatmap.objects[1];
            expect(slider.kind).toBe("slider");
            if (slider.kind === "slider") {
                expect(slider.repeats).toBe(1);
                expect(slider.expectedDistance).toBe(100);
                expect(slider.anchors[0].curve).toBe(CurveType.Linear);
                expect(slider.nodeSoundFlags).toEqual([2, 8, 4]);
            }

            const spinner = beatmap.objects[2];
            expect(spinner.kind).toBe("spinner");
            if (spinner.kind === "spinner")
                expect(spinner.endTime).toBe(5500);

            const hold = beatmap.objects[3];
            expect(hold.kind).toBe("hold");
            if (hold.kind === "hold")
                expect(hold.endTime).toBe(7200);
        });

        it("parses break periods and timing/effect points", () => {
            const beatmap = new Beatmap(
                [
                    "osu file format v14",
                    "[Events]",
                    "0,0,\"bg.jpg\",0,0",
                    "2,10000,15000",
                    "[TimingPoints]",
                    "0,500,4,1,0,100,1,0",
                    "5000,-50,4,2,1,80,0,1",
                    "[HitObjects]",
                    "256,192,1000,1,0"
                ].join("\n"),
                "full"
            );

            expect(beatmap.metadata?.backgroundFile).toBe("bg.jpg");
            expect(beatmap.breaks).toEqual([{startTime: 10000, endTime: 15000}]);
            expect(beatmap.timing.beatLengths[0]).toBe(500);
            expect(beatmap.timing.velocityMultipliers[1]).toBeCloseTo(2, 10);
            expect(beatmap.timing.kiaiFlags[1]).toBe(1);
        });

        it("accepts UTF-8 Uint8Array input", () => {
            const bytes = new TextEncoder().encode(
                "osu file format v14\n[General]\nMode: 1\n[HitObjects]\n256,192,1000,1,0"
            );
            const beatmap = new Beatmap(bytes, "fast");

            expect(beatmap.mode).toBe("taiko");
            expect(beatmap.objects).toHaveLength(1);
        });
    });

    describe("Encoder", () => {
        const roundTripMaps = [
            "Kotera Kanako - Ashita e no Kodou (Spring Roll) [Insane].osu",
            "wa. vs celas - Vajuranda (Lundlerol) [Oni].osu",
            "Kraster - Remember History (Short Ver.) (Serval) [CTB Lunatic].osu",
            "nayuta - Toki wo Kizamu Uta (Hanyuu) [7K MX].osu"
        ];

        it.each(roundTripMaps)(
            "%s round-trips through encode() -> Beatmap with identical difficulty & combo",
            name => {
                const full = loadBeatmap(name, "full");
                const encoded = full.encode();

                expect(encoded.startsWith("osu file format v128")).toBe(true);

                const reparsed = new Beatmap(encoded, "full");
                expect(reparsed.mode).toBe(full.mode);
                expect(reparsed.objects.length).toBe(full.objects.length);
                expect(reparsed.metadata?.title).toBe(full.metadata?.title);
                expect(reparsed.metadata?.backgroundFile).toBe(full.metadata?.backgroundFile);

                const origDiff = new Difficulty().calculate(full);
                const reDiff = new Difficulty().calculate(reparsed);
                expect(reDiff.maxCombo).toBe(origDiff.maxCombo);
                expect(reDiff.starRating).toBe(origDiff.starRating);
            }
        );
    });
});
