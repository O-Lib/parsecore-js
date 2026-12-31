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

import {clamp, nonNeg, pow} from "../../core/math";
import {hasMod, ModFlag, resolveMods} from "../../core/mods";
import type {
    CatchDifficultyAttributes,
    CatchPerformanceAttributes,
    CatchScoreInput
} from "./types";

/**
 * Calculates osu!catch performance points (PP) from precomputed difficulty attributes and optional
 * score statistics, matching osu! C# `CatchPerformanceCalculator`.
 *
 * @param attrs - Difficulty attributes produced by {@link calculateCatchDifficulty}.
 * @param score - Optional score metrics; omitted fields default to an SS full combo.
 * @returns Performance result containing the final PP value.
 * @example
 * ```ts
 * const perf = calculateCatchPerformance(attrs, { maxCombo: 512, misses: 1, tinyDropletMisses: 3 });
 * console.log(perf.pp);
 * ```
 */
export function calculateCatchPerformance(
    attrs: CatchDifficultyAttributes,
    score?: CatchScoreInput
): CatchPerformanceAttributes {
    const mods = resolveMods(attrs.mods, "catch");

    // 1. Resolve hit/miss counts, deriving omitted hit counts from beatmap totals.
    let misses = Math.max(0, nonNeg(score?.misses));
    let dropletMisses = Math.max(0, nonNeg(score?.dropletMisses));
    const tinyDropletMisses = Math.max(0, nonNeg(score?.tinyDropletMisses));

    let fruits = score?.fruits !== undefined
        ? nonNeg(score.fruits)
        : Math.max(0, attrs.fruitCount - misses);

    let droplets = score?.droplets !== undefined
        ? nonNeg(score.droplets)
        : Math.max(0, attrs.dropletCount - dropletMisses);

    const tinyDroplets =
        score?.tinyDroplets !== undefined
            ? nonNeg(score.tinyDroplets)
            : Math.max(0, attrs.tinyDropletCount - tinyDropletMisses);

    let scoreMaxCombo = clamp(nonNeg(score?.maxCombo, attrs.maxCombo), 0, attrs.maxCombo);

    // For "if FC" simulation, restore full combo and convert combo-breaking misses into hits
    // while leaving tiny-droplet misses intact (they affect accuracy only).
    if (score?.ifFC) {
        scoreMaxCombo = attrs.maxCombo;
        fruits = score.fruits !== undefined ? fruits + misses : attrs.fruitCount;
        droplets = score.droplets !== undefined ? droplets + dropletMisses: attrs.dropletCount;
        misses = 0;
        dropletMisses = 0;
    }

    // 2. Compute accuracy over all objects and combo-bearing object count for length scaling.
    const countMiss = Math.max(misses + dropletMisses, 0);
    const totalSuccessfulHits = fruits + droplets + tinyDroplets;
    const totalHits = totalSuccessfulHits + tinyDropletMisses + countMiss;
    const totalComboHits = fruits + droplets + countMiss;
    const accuracy = totalHits === 0 ? 0 : clamp(totalSuccessfulHits / totalHits, 0, 1);

    // 3. Base PP from star rating, length bonus (linear up to 2500 combo hits, logarithmic beyond),
    //    miss penalty (3% per miss), and combo scaling.
    const lengthBonus =
        0.95 +
        0.3 * Math.min(1, totalComboHits / 2500) +
        (totalComboHits > 2500 ? Math.log10(totalComboHits / 2500) * 0.475 : 0);

    let value = pow(5 * Math.max(1, attrs.starRating / 0.0049) - 4, 2) / 100000;
    value *= lengthBonus;
    value *= pow(0.97, countMiss);

    if (attrs.maxCombo > 0)
        value *= Math.min(pow(scoreMaxCombo, 0.35) / pow(attrs.maxCombo, 0.35), 1);

    // 4. Approach rate multiplier: steeper bonus above AR 9 and AR 10, plus a small low-AR reading bonus (< 8).
    const approachRate = attrs.approachRate;

    let approachRateFactor = 1;
    if (approachRate > 9)
        approachRateFactor += 0.1 * (approachRate - 9);

    if (approachRate > 10)
        approachRateFactor += 0.1 * (approachRate - 10);
    else if (approachRate < 8)
        approachRateFactor += 0.025 * (8 - approachRate);

    value *= approachRateFactor;

    // 5. Mod bonuses (HD piecewise at AR 10, FL scaled by lengthBonus), accuracy^5.5, and NF penalty.
    if (hasMod(mods, ModFlag.HD)) {
        if (approachRate <= 10)
            value *= 1.05 + 0.075 * (10 - approachRate);
        else
            value *= 1.01 + 0.04 * (11 - Math.min(11, approachRate));
    }

    if (hasMod(mods, ModFlag.FL))
        value *= 1.35 * lengthBonus;

    value *= pow(accuracy, 5.5);

    if (hasMod(mods, ModFlag.NF))
        value *= Math.max(0.9, 1 - 0.02 * countMiss);

    return {
        mode: "catch",
        pp: value
    };
}
