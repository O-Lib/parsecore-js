import {describe, expect, it} from "vitest";
import {bakeCurve, getSliderCurve, sampleCurve} from "../src/core/curve/slider-curve";
import {introsort} from "../src/core/introsort";
import {
    bankersRound,
    clamp,
    erf,
    erfInv,
    pNorm,
    pow,
    sigmoid,
    smoothstep,
    toInt32,
    unlerp
} from "../src/core/math";
import {applyDifficultyMods, hasMod, ModFlag, resolveMods} from "../src/core/mods";
import {createXorshift, nextBit, nextFloat, nextInt31, nextIntRange} from "../src/core/prng";
import {adjustedBeatLength, circleSizeScale, mapRange, unmapRange} from "../src/core/scaling";
import {CurveType, type SliderObject} from "../src/core/types";
import {osuApproachTiming, osuTimingWindows, taikoTimingWindows} from "../src/core/windows";
import {approximate} from "./TestUtils";

describe("Core", () => {
    describe("PRNG (Xorshift128)", () => {
        it("matches osu!stable's exact int31 sequence for seed 1337", () => {
            const rng = createXorshift(1337);
            const seq = Array.from({length: 10}, () => nextInt31(rng));

            expect(seq).toEqual([
                274941776,
                514112300,
                938046240,
                1928063929,
                2025352051,
                1132384915,
                1072880047,
                317283275,
                691095830,
                477031657
            ]);
        });

        it("matches osu!stable's exact sequence for seed 0", () => {
            const rng = createXorshift(0);
            const seq = Array.from({length: 5}, () => nextInt31(rng));

            expect(seq).toEqual([
                273327012,
                512581597,
                935368660,
                1925320520,
                936428855
            ]);
        });

        it("matches osu!stable's float fractions and ranged draws", () => {
            const rng = createXorshift(1337);
            const fracs = Array.from({length: 5}, () => nextFloat(rng));

            expect(fracs).toEqual([
                0.1280297413468361,
                0.23940219543874264,
                0.43681181967258453,
                0.8978247311897576,
                0.94312804332003
            ]);

            const rng2 = createXorshift(1337);
            for (let i = 0; i < 50; i++) {
                const v = nextIntRange(rng2, -20, 20);
                expect(v).toBeGreaterThanOrEqual(-20);
                expect(v).toBeLessThan(20);
            }
        });

        it("extracts 32 bits per uint32 refill in nextBit", () => {
            const rng = createXorshift(1337);
            const bits = Array.from({length: 40}, () => nextBit(rng));

            expect(bits.some(Boolean)).toBe(true);
            expect(bits.some(b => !b)).toBe(true);
        });
    });

    describe("Introsort", () => {
        it("sorts numbers in ascending order including heap-sort fallback for large arrays", () => {
            const arr = Array.from({length: 200}, (_, i) => ((i * 73) % 200) - 100);
            const expected = [...arr].sort((a, b) => a - b);

            introsort(arr, (a, b) => a - b);
            expect(arr).toEqual(expected);
        });

        it("reproduces .NET unstable introsort order on equal keys", () => {
            const items = [
                {k: 1000, col: 0},
                {k: 1000, col: 1},
                {k: 1000, col: 2},
                {k: 1000, col: 3}
            ];
            introsort(items, (a, b) => a.k - b.k);

            expect(items.map(x => x.col)).toEqual([2, 3, 0, 1]);
        });
    });

    describe("Math", () => {
        it("computes banker's rounding (round half to even)", () => {
            expect(bankersRound(0.5)).toBe(0);
            expect(bankersRound(1.5)).toBe(2);
            expect(bankersRound(2.5)).toBe(2);
            expect(bankersRound(3.5)).toBe(4);
            expect(bankersRound(4.4)).toBe(4);
            expect(bankersRound(4.6)).toBe(5);
        });

        it("cuts numbers off to int32 without wrapping around", () => {
            expect(toInt32(2.9)).toBe(2);
            expect(toInt32(-2.9)).toBe(-2);
            expect(toInt32(2147483647)).toBe(2147483647);
            expect(toInt32(2147483671)).toBe(2147483647);
            expect(toInt32(-2147483700)).toBe(-2147483648);
        });

        it("evaluates pow, pNorm, clamp, unlerp, smoothstep, sigmoid, erf, and erfInv", () => {
            expect(pow(3, 0)).toBe(1);
            expect(pow(3, 1)).toBe(3);
            expect(pow(3, 2)).toBe(9);
            expect(pow(3, 3)).toBe(27);
            expect(pow(3, 4)).toBe(81);
            expect(pow(3, 5)).toBe(243);
            expect(pNorm(2, 3, 4)).toEqual(approximate(5));
            expect(clamp(15, 0, 10)).toBe(10);
            expect(clamp(-5, 0, 10)).toBe(0);
            expect(unlerp(5, 0, 10)).toBe(0.5);
            expect(smoothstep(5, 0, 10)).toBe(0.5);
            expect(sigmoid(10, 10, 1)).toBe(0.5);
            expect(erf(0)).toBe(0);
            expect(erfInv(0)).toBe(0);
            expect(erf(erfInv(0.75))).toEqual(approximate(0.75, {rel: 1e-3}));
        });
    });

    describe("Mods", () => {
        it("resolves acronym strings, bitmasks, and structured ModSpec arrays", () => {
            const hddt = resolveMods("HDDT", "osu");
            expect(hasMod(hddt, ModFlag.HD)).toBe(true);
            expect(hasMod(hddt, ModFlag.DT)).toBe(true);
            expect(hddt.clockRate).toBe(1.5);

            const customDt = resolveMods([{acronym: "DT", speedChange: 1.25}, "HR"], "osu");
            expect(customDt.clockRate).toBe(1.25);
            expect(hasMod(customDt, ModFlag.HR)).toBe(true);

            // The game allows 1.01 to 2 for DT and 0.5 to 0.99 for HT.
            expect(resolveMods([{acronym: "DT", speedChange: 100}], "osu").clockRate).toBe(2);
            expect(resolveMods([{acronym: "NC", speedChange: -1}], "osu").clockRate).toBe(1.01);
            expect(resolveMods([{acronym: "HT", speedChange: 1e-9}], "osu").clockRate).toBe(0.5);
            expect(resolveMods([{acronym: "DC", speedChange: 3}], "osu").clockRate).toBe(0.99);
            expect(() => resolveMods([{acronym: "DT", speedChange: Number.NaN}], "osu")).toThrow(RangeError);

            const legacyBits = resolveMods(8 | 16 | 64, "osu");
            expect(hasMod(legacyBits, ModFlag.HD)).toBe(true);
            expect(hasMod(legacyBits, ModFlag.HR)).toBe(true);
            expect(hasMod(legacyBits, ModFlag.DT)).toBe(true);

            const maniaKeys = resolveMods("4KDS", "mania");
            expect(maniaKeys.maniaKeys).toBe(4);
            expect(hasMod(maniaKeys, ModFlag.DS)).toBe(true);
        });

        it("accepts all osu!lazer mods per ruleset and decodes legacy SD/PF bitmasks cleanly", () => {
            const osu = resolveMods(["SD", "MR", "MU", "BR"], "osu");
            expect(osu.applied.map(m => m.acronym)).toEqual(["SD", "MR", "MU", "BR"]);
            const taiko = resolveMods(["PF", "CS", "SW", "SR"], "taiko");
            expect(taiko.applied.map(m => m.acronym)).toEqual(["PF", "CS", "SW", "SR"]);
            const catchMods = resolveMods(["SD", "FF", "MF", "MR"], "catch");
            expect(catchMods.applied.map(m => m.acronym)).toEqual(["SD", "FF", "MF", "MR"]);
            const mania = resolveMods(["FI", "HO", "CS", "MR"], "mania");
            expect(mania.applied.map(m => m.acronym)).toEqual(["FI", "HO", "CS", "MR"]);
            const legacyPf = resolveMods(32 | 16384, "osu");
            expect(legacyPf.applied.map(m => m.acronym)).toEqual(["PF"]);
        });
        it("rejects incompatible, duplicate, and unsupported mods per ruleset", () => {
            expect(() => resolveMods("EZHR", "osu")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("DTHT", "osu")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("DTNC", "osu")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("NFSD", "osu")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("SDPF", "osu")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("HDTC", "osu")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("BLFL", "osu")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("EZDA", "osu")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("RDSW", "taiko")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("ATRF", "catch")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("4K7K", "mania")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("HDFI", "mania")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("HOIN", "mania")).toThrow(/Incompatible mods/);
            expect(() => resolveMods("DTDT", "osu")).toThrow(/Duplicate mod/);
            expect(() => resolveMods(["HR", "HR"], "catch")).toThrow(/Duplicate mod/);
            expect(() => resolveMods("4K", "osu")).toThrow(/not available in osu/);
            expect(() => resolveMods("SO", "taiko")).toThrow(/not available in taiko/);
            expect(() => resolveMods("AP", "catch")).toThrow(/not available in catch/);
            expect(() => resolveMods("XX", "osu")).toThrow(/not available in osu/);
        });

        it("applies EZ, HR, and DA difficulty adjustments accurately", () => {
            const base = {hp: 6, cs: 4, od: 8, ar: 9, sliderMultiplier: 1.4, sliderTickRate: 1};

            const ez = applyDifficultyMods(base, resolveMods("EZ", "osu"));
            expect(ez.cs).toBe(2);
            expect(ez.ar).toBe(4.5);
            expect(ez.od).toBe(4);
            expect(ez.hp).toBe(3);

            const hr = applyDifficultyMods(base, resolveMods("HR", "osu"));
            expect(hr.cs).toBe(Math.fround(4 * Math.fround(1.3)));
            expect(hr.ar).toBe(10);
            expect(hr.od).toBe(10);
            expect(hr.hp).toBe(Math.fround(6 * Math.fround(1.4)));

            const da = applyDifficultyMods(
                base,
                resolveMods([{acronym: "DA", cs: 5.5, ar: 10.5, od: 9.5, hp: 7}], "osu")
            );
            expect(da.cs).toBe(5.5);
            expect(da.ar).toBe(10.5);
            expect(da.od).toBe(9.5);
            expect(da.hp).toBe(7);
        });
    });

    describe("Curves, Scaling & Windows", () => {
        it("approximates linear, circular arc, B-spline, and Catmull curves", () => {
            const linear = bakeCurve(
                [{x: 0, y: 0, curve: CurveType.Linear}, {x: 100, y: 0}],
                undefined,
                false
            );
            expect(linear.distance).toEqual(approximate(100, {rel: 1e-6}));

            const arc = bakeCurve(
                [{x: 0, y: 0, curve: CurveType.PerfectCurve}, {x: 50, y: 50}, {x: 100, y: 0}],
                undefined,
                false
            );
            expect(arc.pointCount).toBeGreaterThan(3);
            expect(arc.distance).toBeGreaterThan(150);

            const bspline = bakeCurve(
                [{x: 0, y: 0, curve: CurveType.BSpline}, {x: 50, y: 100}, {x: 100, y: 0}],
                undefined,
                false
            );
            expect(bspline.pointCount).toBeGreaterThan(3);

            const catmull = bakeCurve(
                [{x: 0, y: 0, curve: CurveType.Catmull}, {x: 50, y: 50}, {x: 100, y: 0}],
                undefined,
                false
            );
            expect(catmull.pointCount).toBeGreaterThan(3);
        });

        it("caches baked slider curves and flips Y cleanly for HR", () => {
            const slider: SliderObject = {
                kind: "slider",
                startTime: 1000,
                x: 100,
                y: 100,
                newCombo: false,
                comboOffset: 0,
                soundFlags: 0,
                sliderVelocity: 1,
                generateTicks: true,
                repeats: 0,
                expectedDistance: 100,
                anchors: [
                    {x: 0, y: 0, curve: CurveType.Linear},
                    {x: 100, y: 50}
                ]
            };

            const c1 = getSliderCurve(slider, false, false);
            const c2 = getSliderCurve(slider, false, false);
            const cHr = getSliderCurve(slider, false, true);

            expect(c1).toBe(c2);
            expect(c1).not.toBe(cHr);

            const pt = {x: 0, y: 0};
            const ptHr = {x: 0, y: 0};
            sampleCurve(c1, 1, pt);
            sampleCurve(cHr, 1, ptHr);
            expect(pt.x).toEqual(approximate(ptHr.x, {rel: 1e-6}));
            expect(pt.y).toEqual(approximate(-ptHr.y, {rel: 1e-6}));
        });

        it("computes scaling ranges and timing windows accurately", () => {
            expect(mapRange(5, 1800, 1200, 450)).toBe(1200);
            expect(unmapRange(450, 1800, 1200, 450)).toBe(10);
            expect(circleSizeScale(4, false)).toBeGreaterThan(0);
            expect(adjustedBeatLength(2, 500, "osu")).toBe(250);

            expect(osuApproachTiming(9)).toEqual({preempt: 600, fadeIn: 400});
            expect(osuTimingWindows(8).great).toBe(31.5);
            expect(taikoTimingWindows(5).great).toBe(34.5);
        });
    });
});
