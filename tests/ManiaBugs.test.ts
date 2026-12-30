// Checks five small, made-up maps that got wrong values in osu!mania.
//
// Put this file into tests/ and the folder bug-maps/ next to package.json, then run:
//
//     npx vitest run tests/ManiaBugs.test.ts
//
// The expected values are the ones that ParseCore for Rust calculates.

import {readFileSync} from "node:fs";
import {describe, expect, it} from "vitest";
import {Beatmap, Difficulty, Performance} from "../src";

const CASES = [
    {
        file: "68152016.osu",
        problem: "note at the int32 limit, mania map",
        stars: 0.05399999999999999,
        maxCombo: 2,
        pp: 0.010987070180452247
    },
    {
        file: "42353755.osu",
        problem: "note at the int32 limit, converted map",
        stars: 0.05399999999999999,
        maxCombo: 2,
        pp: 0.010987070180452247
    },
    {
        file: "78699979.osu",
        problem: "slider that ends past the int32 limit",
        stars: 0.2327058553767244,
        maxCombo: 6,
        pp: 0.03325396511726795
    },
    {
        file: "97114311.osu",
        problem: "negative beat length",
        stars: 0.156199006035093,
        maxCombo: 9,
        pp: 0.010988534927843322
    },
    {
        file: "83017139.osu",
        problem: "beat longer than 60,000 ms",
        stars: 0.11480431657825135,
        maxCombo: 1717,
        pp: 0.010988534927843322
    }
];

// Ten decimals are enough here and keep the output easy to read.
const round = (value: number) => Number(value.toFixed(10));

describe("Mania bugs", () => {
    it.each(CASES)("$file ($problem)", ({file, stars, maxCombo, pp}) => {
        const text = readFileSync(new URL(`../bug-maps/${file}`, import.meta.url), "utf-8");
        const difficulty = new Difficulty({mode: "mania"}).calculate(new Beatmap(text, "fast"));
        const performance = new Performance(difficulty).calculate();

        expect({
            stars: round(difficulty.starRating),
            maxCombo: difficulty.maxCombo,
            pp: round(performance.pp)
        }).toEqual({
            stars: round(stars),
            maxCombo,
            pp: round(pp)
        });
    });
});
