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
import {BeatmapDifficulty} from "../src";
import {ControlPointInfo} from "../src/Parse/Sections/ControlPointInfo";
import {HitCircle} from "../src/RulesetOsu/Objects/OsuHitObject";
import {CircularArcProperties} from "../src/Utils/CircularArcProperties";
import {toF32} from "../src/Utils/ConvertNumber";
import {LegacyRandom} from "../src/Utils/LegacyRandom";
import {CIRCULAR_ARC_TOLERANCE, circularArcToPiecewiseLinear} from "../src/Utils/PathApproximator";
import {RulesetExtensions} from "../src/Utils/RulesetExtensions";
import {Vector2} from "../src/Utils/Vector2";
import {approximate} from "./TestUtils";

describe("Utils", () => {
    describe("LegacyRandom", () => {
        const seed = 1337;

        it("The raw sequence matches osu", () => {
            const rng = new LegacyRandom(seed);

            expect(Array.from({length: 10}, () => rng.next())).toEqual([
                274941776,
                514112300,
                938046240,
                1928063929,
                2025352051,
                1132384915,
                1072880047,
                317283275,
                691095830,
                477031657,
            ]);
        });

        it("A zero seed is not a special case", () => {
            const rng = new LegacyRandom(0);

            expect(Array.from({length: 5}, () => rng.next())).toEqual([
                273327012,
                512581597,
                935368660,
                1925320520,
                936428855,
            ]);
        });

        it("Fractions match osu", () => {
            const rng = new LegacyRandom(seed);

            expect(Array.from({length: 5}, () => rng.nextNumber())).toEqual([
                0.1280297413468361,
                0.23940219543874264,
                0.43681181967258453,
                0.8978247311897576,
                0.94312804332003,
            ]);
        });

        it("A bounded draw matches osu", () => {
            const rng = new LegacyRandom(seed);

            expect(Array.from({length: 10}, () => rng.next(-20, 20))).toEqual([
                -14,
                -10,
                -2,
                15,
                17,
                1,
                0,
                -14,
                -7,
                -11,
            ]);
        });

        it("A single bound counts from zero", () => {
            const rng = new LegacyRandom(seed);

            expect(Array.from({length: 5}, () => rng.next(100))).toEqual([
                12, 23, 43, 89, 94
            ]);
        });

        it("Bits come from one draw at time", () => {
            const rng = new LegacyRandom(seed);

            expect(Array.from({length: 16}, () => rng.nextBoolean())).toEqual([
                false, false, false, false, true, false, true, false,
                true, true, true, false, false, false, true, false
            ]);
        });

        it("The same seed replays the same beatmap", () => {
            const first = new LegacyRandom(seed);
            const second = new LegacyRandom(seed);

            expect(Array.from({length: 20}, () => first.next()))
                .toEqual(Array.from({length: 20}, () => second.next()));
        });
    });

    describe("PathApproximator", () => {
        const wide_arc = [Vector2.zero, new Vector2(92, -16), new Vector2(192, -20)];

        it("Tolerance is single precision", () => {
            expect(CIRCULAR_ARC_TOLERANCE).toEqual(toF32(0.1));
            expect(CIRCULAR_ARC_TOLERANCE).not.toEqual(0.1);
        });

        it("Wide arc properties", () => {
            const properties = new CircularArcProperties(wide_arc);

            expect(properties.isValid).toBeTruthy();
            expect(properties.radius).toEqual(732.165771484375);
            expect(properties.thetaRange).toEqual(approximate(0.26442425920129065, {abs: 1e-15}));
        });

        it("Wide arc point count", () => {
            const points = circularArcToPiecewiseLinear(wide_arc);
            expect(points.length).toBe(9);
        });

        it("Wide arc points", () => {
            const points = circularArcToPiecewiseLinear(wide_arc);
            const expected = [
                {vecX: 0, vecY: 0},
                {vecX: 23.618682861328125, vecY: -5.2686767578125},
                {vecX: 47.398590087890625, vecY: -9.75390625},
                {vecX: 71.31372833251953, vecY: -13.4508056640625},
                {vecX: 95.33797454833984, vecY: -16.35546875},
                {vecX: 119.44508361816406, vecY: -18.4644775390625},
                {vecX: 143.60873413085938, vecY: -19.7757568359375},
                {vecX: 167.80252075195312, vecY: -20.28778076171875},
                {vecX: 192, vecY: -20}
            ];

            expect(points.map(p => ({vecX: p.x, vecY: p.y}))).toEqual(expected);
        });

        it("Collinear points fall back to bezier", () => {
            const points = circularArcToPiecewiseLinear([
                Vector2.zero, new Vector2(50, 0), new Vector2(100, 0)
            ]);

            expect(points.length).toBeGreaterThan(0);
            expect(points.at(-1)!.x).toEqual(approximate(100));
        });
    });

    describe("SinglePrecision", () => {
        it("Vector components are single precision", () => {
            const vec = new Vector2(0.1, 0.2);

            expect(vec.x).toEqual(toF32(0.1));
            expect(vec.y).toEqual(toF32(0.2));
        });

        it("Length narrows each product separately", () => {
            const vec = new Vector2(0.1, 0.2);
            expect(vec.length).toEqual(0.22360680997371674);
        });

        it("Dot narrows each product separately", () => {
            const {vec1, vec2} = {vec1: new Vector2(0.1, 0.2), vec2: new Vector2(0.3, 0.4)};
            expect(vec1.dot(vec2)).toEqual(0.11000000685453415);
        });

        it("Scale is narrowed at each step", () => {
            for (const circleSize of [0, 3.5, 4, 5, 7.3, 10]) {
                const inner = toF32(1 - toF32(0.7) * BeatmapDifficulty.difficultyRange(circleSize));
                const expected = toF32(toF32(inner / 2) * toF32(1.00041));

                expect(RulesetExtensions.calculateScaleFromCircleSize(circleSize, true)).toEqual(expected);
            }
        });

        it("Radius stays single precision", () => {
            const difficulty = new BeatmapDifficulty();
            difficulty.circleSize = 4;

            const circle = new HitCircle();
            circle.applyDefaults(new ControlPointInfo(), difficulty);

            expect(circle.radius).toEqual(toF32(circle.radius));
        });

        it("Known radius for circle size five", () => {
            const circle = new HitCircle();
            circle.applyDefaults(new ControlPointInfo(), new BeatmapDifficulty());

            expect(circle.radius).toEqual(approximate(32, {abs: 0.05}));
        });
    });
});