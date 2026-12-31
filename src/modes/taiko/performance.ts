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

import {erf, erfInv, nonNeg, pow, SQRT2, sigmoid, unlerp} from "../../core/math";
import {hasMod, ModFlag, type ResolvedMods, resolveMods} from "../../core/mods";
import type {
    TaikoDifficultyAttributes,
    TaikoPerformanceAttributes,
    TaikoScoreInput
} from "./types";

// 99th-percentile standard normal quantile used for the one-sided Wilson lower bound.
const WILSON_Z = 2.32634787404;

/**
 * Calculates osu!taiko performance points (PP) and estimated unstable rate for a score.
 *
 * When `score` is omitted, calculates PP for a full-combo SS (`n300 = attrs.maxCombo`).
 *
 * @param attrs - Precomputed osu!taiko difficulty attributes.
 * @param score - Optional hit judgements and `ifFC` flag.
 * @returns Total PP, difficulty/accuracy breakdown, and estimated unstable rate.
 */
export function calculateTaikoPerformance(
    attrs: TaikoDifficultyAttributes,
    score?: TaikoScoreInput
): TaikoPerformanceAttributes {
    const mods = resolveMods(attrs.mods, "taiko");

    const countOk = nonNeg(score?.n100);
    const countMeh = nonNeg(score?.n50);
    let countMiss = Math.max(0, nonNeg(score?.misses));
    let countGreat = score?.n300 !== undefined
        ? nonNeg(score.n300)
        : Math.max(0, attrs.maxCombo - countOk - countMeh - countMiss);

    if (score?.ifFC) {
        countGreat = score.n300 !== undefined
            ? countGreat + countMiss
            : Math.max(0, attrs.maxCombo - countOk - countMeh);

        countMiss = 0;
    }

    const totalHits = countGreat + countOk + countMeh + countMiss;
    const greatHitWindow = attrs.greatHitWindow;

    // Multiply standard deviation upper bound (ms) by 10 to obtain osu!'s Unstable Rate scale.
    const estimatedUnstableRate =
        countGreat <= 0 || totalHits <= 0 || greatHitWindow <= 0
            ? undefined
            : computeDeviationUpperBound(countGreat / totalHits, totalHits, greatHitWindow) * 10;

    const totalDifficultHits = totalHits * attrs.consistencyFactor;
    const isConvert = attrs.isConvert;
    const isClassic = hasMod(mods, ModFlag.CL);

    const difficultyValue =
        computeTaikoDifficultyValue(
            mods,
            attrs,
            estimatedUnstableRate,
            totalDifficultHits,
            totalHits,
            countMiss,
            isConvert,
            isClassic
        ) * 1.08;

    const accuracyValue =
        computeTaikoAccuracyValue(
            mods,
            attrs,
            estimatedUnstableRate,
            totalDifficultHits,
            totalHits,
            isConvert
        ) * 1.1;

    return {
        mode: "taiko",
        pp: difficultyValue + accuracyValue,
        difficulty: difficultyValue,
        accuracy: accuracyValue,
        estimatedUnstableRate
    };
}

/**
 * Computes the unscaled difficulty PP component from star rating, estimated unstable rate,
 * miss count, mod bonuses (HD/FL/EZ/CL), and mono-stamina accuracy scaling.
 */
function computeTaikoDifficultyValue(
    mods: ResolvedMods,
    attrs: TaikoDifficultyAttributes,
    estimatedUnstableRate: number | undefined,
    totalDifficultHits: number,
    totalHits: number,
    countMiss: number,
    isConvert: boolean,
    isClassic: boolean
): number {
    if (estimatedUnstableRate === undefined || totalDifficultHits === 0)
        return 0;

    // Penalize effective star rating on rhythm-heavy maps when estimated UR degrades below expected.
    const rhythmExpectedUr = computeDeviationUpperBound(1, totalHits, attrs.greatHitWindow) * 10;
    const rhythmMaximumUr = computeDeviationUpperBound(0.8, totalHits, attrs.greatHitWindow) * 10;
    const rhythmFactor = unlerp(
        attrs.starRating > 0 ? attrs.rhythmDifficulty / attrs.starRating : 0, 0.15, 0.4
    );
    const rhythmPenalty =
        1 -
        sigmoid(
            estimatedUnstableRate,
            (rhythmExpectedUr + rhythmMaximumUr) / 2,
            10 / (rhythmMaximumUr - rhythmExpectedUr),
            0.25 * pow(rhythmFactor, 3)
        );

    const baseDifficulty = 5 * Math.max(1, (attrs.starRating * rhythmPenalty) / 0.11) - 4;
    let difficultyValue = Math.min(
        pow(baseDifficulty, 3) / 69052.51,
        pow(baseDifficulty, 2.25) / 1250
    );
    difficultyValue *= 1 + 0.1 * Math.max(0, attrs.starRating - 10);

    const lengthBonus = 1 + (0.25 * totalDifficultHits) / (totalDifficultHits + 4000);
    difficultyValue *= lengthBonus;

    const missPenalty = 0.97 + (0.03 * totalDifficultHits) / (totalDifficultHits + 1500);
    difficultyValue *= pow(missPenalty, countMiss);

    if (hasMod(mods, ModFlag.HD)) {
        let hiddenBonus = isConvert ? 0.025 : 0.1;

        if (!hasMod(mods, ModFlag.FL)) {
            // Lazer HD without Classic receives a reduced bonus; Classic EZ+HD halves the bonus.
            if (!isClassic)
                hiddenBonus *= 0.2;

            if (hasMod(mods, ModFlag.EZ) && isClassic)
                hiddenBonus *= 0.5;
        }

        difficultyValue *= 1 + hiddenBonus;
    }

    if (hasMod(mods, ModFlag.FL))
        difficultyValue *= Math.max(1, 1.05 - Math.min(attrs.monoStaminaFactor / 50, 1) * lengthBonus);

    // Maps dominated by mono-colour stamina require tighter UR to retain full difficulty PP.
    const monoAccuracyScalingShift = 500 - 100 * (attrs.monoStaminaFactor * 3);

    return (
        difficultyValue *
        pow(
            erf(monoAccuracyScalingShift / (SQRT2 * estimatedUnstableRate)),
            2 + attrs.monoStaminaFactor
        )
    );
}

/**
 * Computes the unscaled accuracy PP component from estimated unstable rate, star rating,
 * effective map length, and Hidden/Flashlight bonuses on native osu!taiko beatmaps.
 */
function computeTaikoAccuracyValue(
    mods: ResolvedMods,
    attrs: TaikoDifficultyAttributes,
    estimatedUnstableRate: number | undefined,
    totalDifficultHits: number,
    totalHits: number,
    isConvert: boolean
): number {
    if (estimatedUnstableRate === undefined || attrs.greatHitWindow <= 0)
        return 0;

    let accuracyValue = 470 * pow(0.9885, estimatedUnstableRate);
    accuracyValue *=
        1 + (pow(50 / estimatedUnstableRate, 2) * pow(attrs.starRating, 2.8)) / 600;

    if (hasMod(mods, ModFlag.HD) && !isConvert)
        accuracyValue *= 1.075;

    accuracyValue *= 1 + (0.3 * totalDifficultHits) / (totalDifficultHits + 4000);

    if (hasMod(mods, ModFlag.FL) && hasMod(mods, ModFlag.HD) && !isConvert) {
        const memoryLengthBonus = Math.min(1.15, pow(totalHits / 1500, 0.3));
        accuracyValue *= Math.max(1, 1.05 * memoryLengthBonus);
    }

    return accuracyValue;
}

/**
 * Estimates an upper bound on hit-timing standard deviation (in ms) from the GREAT hit ratio.
 *
 * Computes the lower bound of a one-sided Wilson score confidence interval (`pLower`) for the
 * probability of landing within `[-greatHitWindow, +greatHitWindow]` and inverts the Gaussian CDF.
 */
function computeDeviationUpperBound(
    accuracy: number,
    totalHits: number,
    greatHitWindow: number
): number {
    const z2 = WILSON_Z * WILSON_Z;
    const pLower =
        (totalHits * accuracy + z2 / 2) / (totalHits + z2) -
        (WILSON_Z / (totalHits + z2)) * Math.sqrt(totalHits * accuracy * (1 - accuracy) + z2 / 4);

    return greatHitWindow / (SQRT2 * erfInv(pLower));
}