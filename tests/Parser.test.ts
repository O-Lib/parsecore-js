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

import {readFileSync} from "node:fs";
import {basename} from "node:path";
import {describe, expect, it} from "vitest";
import {BeatmapDecoder, BeatmapEncoder} from "../src";
import {LegacyControlPointInfo} from "../src/Parse/Sections/ControlPointInfo";
import {DifficultyControlPoint} from "../src/Parse/Sections/ControlPoints/DifficultyControlPoint";
import {EffectControlPoint} from "../src/Parse/Sections/ControlPoints/EffectControlPoint";
import {TimingControlPoint} from "../src/Parse/Sections/ControlPoints/TimingControlPoint";
import {ConvertCircle, ConvertSlider, ConvertSpinner} from "../src/Ruleset/Objects/ConvertHitObject";
import {approximate, beatmapFiles} from "./TestUtils";

const files = beatmapFiles();

describe("Decoder", () => {
    function rawHitObjectLines(path: string): string[] {
        const lines = readFileSync(path, "utf-8")
            .replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);

        const start = lines.findIndex(l => l.trim() === "[HitObjects]");
        if (start === -1)
            return [];

        return lines.slice(start + 1)
            .filter(l => l.trim() !== "" && !l.trimStart().startsWith("//"));
    }

    it("Existing test beatmaps", () => {
        expect(files.length, "no test beatmaps found.").toBeGreaterThan(0);
    });

    it.each(files.map(f => [basename(f), f]))(
        "%s decodes", async (name, path) => {
            const beatmap = await BeatmapDecoder.fromPath(path);
            expect(beatmap.hitObjects.length, `${name} decoded to no hit objects.`).toBeGreaterThan(0);
        }
    );

    it.each(files.map(f => [basename(f), f]))(
        " %s Hit object length matches file", async (_name, path) => {
            const beatmap = await BeatmapDecoder.fromPath(path);
            expect(beatmap.hitObjects.length).toBe(rawHitObjectLines(path).length);
        }
    );

    it.each(files.map(f => [basename(f), f]))(
        "%s hit objects are time ordered", async (name, path) => {
            const beatmap = await BeatmapDecoder.fromPath(path);
            const times = beatmap.hitObjects.map(h => h.startTime);

            expect(times, name).toEqual([...times].sort((a, b) => a - b));
        }
    );

    it("Approach rate falls back to overall difficulty", () => {
        const beatmap = BeatmapDecoder.fromText(
            [
                "osu file format v14",
                "[Difficulty]",
                "OverallDifficulty:7",
                "[HitObjects]",
                "256,192,1000,1,0"
            ].join("\n")
        );
        expect(beatmap.beatmapInfo.difficulty.approachRate).toBe(7);
    });

    it("Explicit approach rate is kept", () => {
        const beatmap = BeatmapDecoder.fromText(
            [
                "osu file format v14",
                "[Difficulty]",
                "ApproachRate:9",
                "OverallDifficulty:7",
                "[HitObjects]",
                "256,192,1000,1,0"
            ].join("\n")
        );
        expect(beatmap.beatmapInfo.difficulty.approachRate).toBe(9);
    });

    it("Early format applies timing offset", () => {
        const beatmap = BeatmapDecoder.fromText(
            "osu file format v4\n[HitObjects]\n256,192,1000,1,0"
        );
        expect(beatmap.hitObjects[0].startTime).toBe(1024);
    });

    it("Modern format applies no offset", () => {
        const beatmap = BeatmapDecoder.fromText(
            "osu file format v14\n[HitObjects]\n256,192,1000,1,0"
        );
        expect(beatmap.hitObjects[0].startTime).toBe(1000);
    });

    it("Spinner is not swallowed by combo offset", () => {
        const beatmap = BeatmapDecoder.fromText(
            "osu file format v14\n[HitObjects]\n256,192,27390,12,6,29168"
        );

        expect(beatmap.hitObjects.length).toBe(1);
        expect(beatmap.hitObjects[0]).toBeInstanceOf(ConvertSpinner);
        expect(beatmap.hitObjects[0].getEndTime()).toBe(29168);
    });

    it("Slider uses declared length", () => {
        const beatmap = BeatmapDecoder.fromText(
            [
                "osu file format v14",
                "[Difficulty]\nSliderMultiplier:1.4",
                "[TimingPoints]\n0,500,4,2,0,60,1,0",
                "[HitObjects]\n0,0,1000,2,0,L|100:0,1,70"
            ].join("\n")
        );
        const slider = beatmap.hitObjects[0] as ConvertSlider;

        expect(slider).toBeInstanceOf(ConvertSlider);
        expect(slider.path.distance).toEqual(approximate(70));
    });

    it("Hit circle position is read", () => {
        const beatmap = BeatmapDecoder.fromText(
            "osu file format v14\n[HitObjects]\n123,45,1000,1,0\n"
        );
        const circle = beatmap.hitObjects[0] as ConvertCircle;

        expect(circle).toBeInstanceOf(ConvertCircle);
        expect([circle.x, circle.y]).toEqual([123, 45]);
    });

    it("Breaks are read", () => {
        const beatmap = BeatmapDecoder.fromText(
            "osu file format v14\n[Events]\n2,1000,2000\n[HitObjects]\n0,0,1,1,0\n"
        );

        expect(beatmap.breaks.length).toBe(1);
        expect(beatmap.breaks[0].duration).toBe(1000);
    });

    it("TimingPoint lookup returns active point", () => {
        const tp1 = new TimingControlPoint();
        tp1.beatLength = 500;

        const tp2 = new TimingControlPoint();
        tp2.beatLength = 250;

        const legacyCP = new LegacyControlPointInfo();
        legacyCP.add(0, tp1);
        legacyCP.add(1000, tp2);

        expect(legacyCP.timingPointAt(0).bpm).toBe(120);
        expect(legacyCP.timingPointAt(999).bpm).toBe(120);
        expect(legacyCP.timingPointAt(1000).bpm).toBe(240);
        expect(legacyCP.timingPointAt(5000).bpm).toBe(240);
    });

    it("Lookup before first point falls back to it", () => {
        const timingPoint = new TimingControlPoint();
        timingPoint.beatLength = 500;

        const legacyCP = new LegacyControlPointInfo();
        legacyCP.add(1000, timingPoint);

        expect(legacyCP.timingPointAt(0).bpm).toBe(120);
    });

    it("Redundant points are dropped", () => {
        const difficultyPoint = new DifficultyControlPoint();
        difficultyPoint.sliderVelocity = 2;

        const difficultyPoint2 = new DifficultyControlPoint();
        difficultyPoint2.sliderVelocity = 2;

        const legacyCP = new LegacyControlPointInfo();

        expect(legacyCP.add(0, difficultyPoint)).toBeTruthy();
        expect(legacyCP.add(100, difficultyPoint2)).toBeFalsy();
        expect(legacyCP.difficultyPoints.length).toBe(1);
    });

    it("TimingPoints are never redundant", () => {
        const timingPoint = new TimingControlPoint();
        timingPoint.beatLength = 500;

        const timingPoint2 = new TimingControlPoint();
        timingPoint2.beatLength = 500;

        const legacyCP = new LegacyControlPointInfo();
        legacyCP.add(0, timingPoint);
        legacyCP.add(1000, timingPoint2);

        expect(legacyCP.timingPoints.length).toBe(2);
        expect(legacyCP.timingPoints.map(tp => tp.time)).toEqual([0, 1000]);
    });

    it("Effect point defaults outside range", () => {
        const effectPoint = new EffectControlPoint();
        effectPoint.kiaiMode = true;

        const legacyCP = new LegacyControlPointInfo();
        legacyCP.add(500, effectPoint);

        expect(legacyCP.effectPointAt(0).kiaiMode).toBeFalsy();
        expect(legacyCP.effectPointAt(500).kiaiMode).toBeTruthy();
    });

    it("Beat length is clamped", () => {
        const tp1 = new TimingControlPoint();
        tp1.beatLength = 1e9;

        const tp2 = new TimingControlPoint();
        tp2.beatLength = 0;

        expect(tp1.beatLength).toBe(60000);
        expect(tp2.beatLength).toBe(6);
    });
});

describe("Encoder", () => {
    const golden_sections = [
        {
            name: "Kenji Ninuma - DISCOPRINCE (peppy) [Normal].osu",
            section: "[TimingPoints]",
            expected: ["142,500.004999999999,4,1,0,100,1,0"]
        },
        {
            name: "Shuhei Kita - Soul Phrase (HakuNoKaemi) [Orpheus Telos].osu",
            section: "[TimingPoints]",
            expected: [
                "635,-100,4,0,2,60,0,0",
                "1317,340.909090909091,4,1,2,60,1,0",
                "5834,-100,4,1,0,60,0,0",
            ]
        }
    ];

    async function encode(path: string): Promise<string> {
        return new BeatmapEncoder(await BeatmapDecoder.fromPath(path)).encodeToString();
    }

    function getSection(text: string, name: string): string[] {
        const lines = text.replace(/\r\n/g, "\n").split("\n");
        const index = lines.indexOf(name);

        if (index === -1)
            throw new Error(`Section ${name} not found.`);

        const start = index + 1;

        let end = lines.findIndex(
            (line, i) => i >= start && line.startsWith("[")
        );
        if (end === -1)
            end = lines.length;

        return lines.slice(start, end).filter(line => line.length > 0);
    }

    it("The format version is the one osu writes", async () => {
        const text = await encode(files[0]);
        expect(text.startsWith(`osu file format v${BeatmapEncoder.FIRST_LAZER_VERSION}`)).toBeTruthy();
    });

    it("Lines end the way osu ends them", async () => {
        const text = await encode(files[0]);

        expect(text).toContain("\r\n");
        expect(text.replace(/\r\n/g, "")).not.toContain("\n");
    });

    it("Every section is written", async () => {
        const text = await encode(files[0]);
        const position = [
            "[General]",
            "[Editor]",
            "[Metadata]",
            "[Difficulty]",
            "[Events]",
            "[TimingPoints]",
            "[HitObjects]",
        ].map(name => text.indexOf(name));

        for (const pos of position) {
            expect(pos).toBeGreaterThan(0);
        }

        expect(position).toEqual([...position].sort((a, b) => a - b));
    });

    it("A single precision setting is not written out in full", async () => {
        const path = files.filter(f => basename(f).startsWith("Kenji Ninuma - DISCOPRINCE"))[0];

        expect(await encode(path)).toContain("StackLeniency: 0.7\r\n");
        expect(await encode(path)).not.toContain("0.699999988079071");
    });

    it.each(golden_sections)(
        "$name - section matches osu", async ({name, section, expected}) => {
            const path = files.filter(f => basename(f) === name)[0];
            const lines = getSection(await encode(path), section);

            for (const wanted of expected)
                expect(lines).toContain(wanted);
        }
    );

    it("A red and an inherited line on one millisecond collapse", async () => {
        const path = files.filter(f => basename(f).startsWith("Shuhei Kita - Soul Phrase"))[0];
        const decoded = await BeatmapDecoder.fromPath(path);
        const legacyCP = decoded.controlPoints as LegacyControlPointInfo;
        const time1317 = legacyCP.samplePoints.filter(s => s.time === 1317);

        expect(time1317.length).toBe(1);
        expect(time1317[0].sampleBank).toBe("normal");
        expect(time1317[0].sampleVolume).toBe(60);
    });

    it("A beatmap survives a round trip", async () => {
        const path = files.filter(f => basename(f).startsWith("Kenji Ninuma - DISCOPRINCE"))[0];
        const once = await encode(path);
        const twice = new BeatmapEncoder(BeatmapDecoder.fromText(once)).encodeToString();

        expect(once).toEqual(twice);
    });

    it("A beatmap of no legacy ruleset is refused", () => {
        const decoded = BeatmapDecoder.fromText(
            "osu file format v14\n[General]\nMode: 0\n[HitObjects]\n"
        );
        decoded.beatmapInfo.ruleset.ID = 4;

        expect(() => new BeatmapEncoder(decoded)).toThrow();
    });
});