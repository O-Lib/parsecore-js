// MIT License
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
//

import {clamp, nonNeg} from "../../core/math";
import {hasMod, ModFlag, resolveMods} from "../../core/mods";
import type {
    ManiaDifficultyAttributes,
    ManiaPerformanceAttributes,
    ManiaScoreInput
} from "./types";

/**
 * Calculates osu!mania performance points (PP) from precomputed difficulty attributes and score data.
 *
 * Implements the osu!lazer / osu! C# mania PP formula: weighted custom accuracy
 * (320 / 300 / 200 / 100 / 50), an 80% accuracy floor (`5 * accuracy - 4`),
 * a length bonus capped at 1,500 judgements, and NoFail / Easy multipliers.
 *
 * @param attrs - Difficulty attributes produced by {@link calculateManiaDifficulty} or gradual stepping.
 * @param score - Optional judgement counts; omitted fields default to 0, and omitted `n320` fills all remaining judgements (100% SS).
 * @returns Total PP and raw difficulty PP before mod multipliers.
 * @example
 * ```ts
 * const perf = calculateManiaPerformance(attrs, { n300: 42, n200: 3, misses: 1 });
 * console.log(perf.pp);
 * ```
 */
export function calculateManiaPerformance(
    attrs: ManiaDifficultyAttributes,
    score?: ManiaScoreInput
): ManiaPerformanceAttributes {
    const mods = resolveMods(attrs.mods, "mania");

    const countGreat = nonNeg(score?.n300);
    const countGood = nonNeg(score?.n200);
    const countOk = nonNeg(score?.n100);
    const countMeh = nonNeg(score?.n50);
    let countMiss = nonNeg(score?.misses);

    // Hold notes produce two judgements in osu!mania (head and tail).
    const totalJudgements = attrs.noteCount + attrs.holdCount * 2;
    let countPerfect = score?.n320 !== undefined
        ? nonNeg(score.n320)
        : Math.max(0, totalJudgements - countGreat - countGood - countOk - countMeh - countMiss);

    // Hypothetical FC replaces misses with MAX (320) judgements.
    if (score?.ifFC) {
        countPerfect = score.n320 !== undefined
            ? countPerfect + countMiss
            : Math.max(0, totalJudgements - countGreat - countGood - countOk - countMeh);

        countMiss = 0;
    }

    // Mania PP uses a 320-weighted custom accuracy rather than ScoreV1 300-capped accuracy.
    const totalHits = countPerfect + countGreat + countGood + countOk + countMeh + countMiss;
    const rawAccuracy =
        totalHits === 0
            ? 0
            : (countPerfect * 320 +
                countGreat * 300 +
                countGood * 200 +
                countOk * 100 +
                countMeh * 50) /
            (totalHits * 320);
    const accuracy = clamp(rawAccuracy, 0, 1);

    // Mod penalties applied after computing base difficulty PP.
    let multiplier = 1;
    if (hasMod(mods, ModFlag.NF))
        multiplier *= 0.75;
    if (hasMod(mods, ModFlag.EZ))
        multiplier *= 0.5;

    // Difficulty value: SR offset (0.15, floor 0.05) raised to 2.2, zeroed below 80% accuracy,
    // scaled by up to +10% length bonus at 1,500+ total judgements.
    const difficulty =
        8 *
        Math.max(attrs.starRating - 0.15, 0.05) ** 2.2 *
        Math.max(0, 5 * accuracy - 4) *
        (1 + 0.1 * Math.min(1, totalHits / 1500));

    return {
        mode: "mania",
        pp: difficulty * multiplier,
        difficulty
    };
}