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

import {harmonicToPerformance} from "../../core/accumulators/harmonic-series";
import {clamp, erf, erfInv, lerp, nonNeg, pNorm, pow, SQRT2, sigmoid, smoothstep, unlerp} from "../../core/math";
import {hasMod, ModFlag, type ResolvedMods, resolveMods} from "../../core/mods";
import {
    OSU_PERFORMANCE_BASE_MULTIPLIER,
    OSU_PERFORMANCE_NORM_EXPONENT,
    osuDifficultyToPerformance,
    sumOsuCognition,
} from "./difficulty";
import {estimateLegacyScoreMisses} from "./legacy-score";
import {flashlightToPerformance} from "./skills";
import type {
    OsuDifficultyAttributes,
    OsuPerformanceAttributes,
    OsuScoreInput,
} from "./types";

/** One-sided 99% normal quantile (`Φ^-1(0.99)`) used in the Wilson lower bound for speed deviation. */
const WILSON_Z = 2.32634787404;

/**
 * Calculates osu!standard performance points (PP) and component breakdown for a score.
 *
 * Supports both lazer scoring (with slider head/tail/large-tick accuracy) and Classic (`CL`)
 * scoring (with combo-based and legacy ScoreV1 score-based miss/sliderbreak estimation).
 *
 * @param attrs - Difficulty attributes previously computed by {@link calculateOsuDifficulty}.
 * @param score - Optional score statistics; defaults to a full-combo SS when omitted.
 * @returns {@link OsuPerformanceAttributes} containing total PP, per-skill PP, and miss/break diagnostics.
 * @example
 * ```ts
 * const attrs = calculateOsuDifficulty(beatmap, ["HD", "HR"]);
 * const perf = calculateOsuPerformance(attrs, { maxCombo: 850, n100: 12, misses: 1 });
 * console.log(perf.pp, perf.aim, perf.speed, perf.accuracy);
 * ```
 */
export function calculateOsuPerformance(
    attrs: OsuDifficultyAttributes,
    score?: OsuScoreInput,
): OsuPerformanceAttributes {
    // 1. Resolve mods, normalize judgement counts, and apply optional `ifFC` projection.
    const mods = resolveMods(attrs.mods, "osu");
    const usingClassicSliderAcc = mods.classicNoSliderHeadAcc;
    const usingScoreV2 = hasMod(mods, ModFlag.SV2);
    const totalObjects = attrs.hitCircleCount + attrs.sliderCount + attrs.spinnerCount;

    const countOk = nonNeg(score?.n100);
    const countMeh = nonNeg(score?.n50);
    let countMiss = Math.max(0, nonNeg(score?.misses));
    let countGreat = score?.n300 !== undefined
        ? nonNeg(score.n300)
        : Math.max(0, totalObjects - countOk - countMeh - countMiss);

    let scoreMaxCombo = clamp(nonNeg(score?.maxCombo, attrs.maxCombo), 0, attrs.maxCombo);
    let legacyTotalScore = score?.legacyTotalScore !== undefined && Number.isFinite(score.legacyTotalScore)
        ? score.legacyTotalScore
        : undefined;

    let sliderTailHits = clamp(nonNeg(score?.sliderTailHits, attrs.sliderCount), 0, attrs.sliderCount);
    let countSliderTickMiss: number;
    let countLargeTickHits: number;

    if (score?.largeTickMisses !== undefined) {
        countSliderTickMiss = clamp(nonNeg(score.largeTickMisses), 0, attrs.largeTickCount);
        countLargeTickHits = clamp(
            nonNeg(score.largeTickHits, Math.max(0, attrs.largeTickCount - countSliderTickMiss)),
            0,
            attrs.largeTickCount
        );
    } else if (score?.largeTickHits !== undefined) {
        countLargeTickHits = clamp(nonNeg(score.largeTickHits), 0, attrs.largeTickCount);
        countSliderTickMiss = attrs.largeTickCount - countLargeTickHits;
    } else {
        countSliderTickMiss = 0;
        countLargeTickHits = attrs.largeTickCount;
    }

    if (score?.ifFC) {
        scoreMaxCombo = attrs.maxCombo;
        countGreat = score.n300 !== undefined
            ? countGreat + countMiss
            : Math.max(0, totalObjects - countOk - countMeh);

        countMiss = 0;
        legacyTotalScore = undefined;
        sliderTailHits = attrs.sliderCount;
        countSliderTickMiss = 0;
        countLargeTickHits = attrs.largeTickCount;
    }

    const totalHits = countGreat + countOk + countMeh + countMiss;
    const totalSuccessfulHits = countGreat + countOk + countMeh;
    const totalImperfectHits = countOk + countMeh + countMiss;
    const countSliderEndsDropped = attrs.sliderCount - sliderTailHits;

    const accuracy = !score?.ifFC && score?.accuracy !== undefined && Number.isFinite(score.accuracy)
        ? clamp(score.accuracy, 0, 1)
        : clamp(
            inferAccuracy(
                usingClassicSliderAcc,
                totalHits,
                countGreat,
                countOk,
                countMeh,
                sliderTailHits,
                attrs.sliderCount,
                countLargeTickHits,
                countSliderTickMiss,
            ),
            0,
            1
        );

    // 2. Estimate effective misses (preferring legacy ScoreV1 score estimation in Classic mode)
    //    and infer Classic aim/speed sliderbreak counts.
    const comboBasedEstimatedMissCount = computeComboBasedMissCount(
        attrs,
        usingClassicSliderAcc,
        scoreMaxCombo,
        countMiss,
        totalImperfectHits,
        countSliderEndsDropped,
        countSliderTickMiss,
    );

    let scoreBasedEstimatedMissCount: number | undefined;
    let effectiveMissCount: number;

    if (
        usingClassicSliderAcc &&
        !usingScoreV2 &&
        legacyTotalScore !== undefined &&
        legacyTotalScore > 0
    ) {
        scoreBasedEstimatedMissCount = estimateLegacyScoreMisses(
            attrs,
            mods,
            legacyTotalScore,
            scoreMaxCombo,
            accuracy,
            countGreat,
            countOk,
            countMeh,
            countMiss,
        );
        effectiveMissCount = scoreBasedEstimatedMissCount;
    } else
        effectiveMissCount = comboBasedEstimatedMissCount;

    effectiveMissCount = Math.max(countMiss, effectiveMissCount);
    effectiveMissCount = Math.min(totalHits, effectiveMissCount);
    effectiveMissCount = Math.max(0, effectiveMissCount);

    let aimEstimatedSliderBreaks = 0;
    let speedEstimatedSliderBreaks = 0;

    if (effectiveMissCount > 0) {
        aimEstimatedSliderBreaks = computeEstimatedSliderBreaks(
            attrs.aimTopWeightedSliderFactor,
            attrs.maxCombo,
            usingClassicSliderAcc,
            scoreMaxCombo,
            countOk,
            countMeh,
            effectiveMissCount,
        );
        speedEstimatedSliderBreaks = computeEstimatedSliderBreaks(
            attrs.speedTopWeightedSliderFactor,
            attrs.maxCombo,
            usingClassicSliderAcc,
            scoreMaxCombo,
            countOk,
            countMeh,
            effectiveMissCount,
        );
    }

    // 3. Apply global mod multipliers (NF, SO) and Relax's OD-scaled 100/50 effective-miss penalty.
    let multiplier = OSU_PERFORMANCE_BASE_MULTIPLIER;

    if (hasMod(mods, ModFlag.NF))
        multiplier *= Math.max(0.9, 1 - 0.02 * effectiveMissCount);

    if (hasMod(mods, ModFlag.SO) && totalHits > 0)
        multiplier *= 1 - pow(attrs.spinnerCount / totalHits, 0.85);

    if (hasMod(mods, ModFlag.RX)) {
        const okMult = 0.75 * Math.max(0, attrs.overallDifficulty > 0 ? 1 - attrs.overallDifficulty / 13.33 : 1);
        const mehMult = Math.max(0, attrs.overallDifficulty > 0 ? 1 - pow(attrs.overallDifficulty / 13.33, 5) : 1);
        effectiveMissCount = Math.min(
            effectiveMissCount + countOk * okMult + countMeh * mehMult,
            totalHits,
        );
    }

    // 4. Evaluate individual skill PP components and aggregate with the L1.1 performance norm.
    const speedDeviation = computeSpeedDeviation(
        attrs,
        totalHits,
        totalSuccessfulHits,
        countOk,
        countMeh,
        countMiss,
    );

    const aimValue = computeAimValue(
        attrs,
        mods,
        usingClassicSliderAcc,
        accuracy,
        scoreMaxCombo,
        totalHits,
        totalImperfectHits,
        countSliderEndsDropped,
        countSliderTickMiss,
        effectiveMissCount,
        aimEstimatedSliderBreaks,
    );

    const speedValue = computeSpeedValue(
        attrs,
        mods,
        totalImperfectHits,
        countSliderTickMiss,
        effectiveMissCount,
        speedEstimatedSliderBreaks,
        speedDeviation,
    );

    const accuracyValue = computeAccuracyValue(
        attrs,
        mods,
        usingClassicSliderAcc,
        usingScoreV2,
        totalHits,
        countGreat,
        countOk,
        countMeh,
    );

    const readingValue = computeReadingValue(
        attrs,
        accuracy,
        effectiveMissCount,
        aimEstimatedSliderBreaks,
    );

    const flashlightValue = computeFlashlightValue(
        attrs,
        mods,
        accuracy,
        scoreMaxCombo,
        totalHits,
        effectiveMissCount,
    );

    const cognitionValue = sumOsuCognition(readingValue, flashlightValue);
    const totalValue =
        pNorm(OSU_PERFORMANCE_NORM_EXPONENT, aimValue, speedValue, accuracyValue, cognitionValue) *
        multiplier;

    return {
        mode: "osu",
        pp: totalValue,
        aim: aimValue,
        speed: speedValue,
        accuracy: accuracyValue,
        flashlight: flashlightValue,
        reading: readingValue,
        effectiveMissCount,
        speedDeviation,
        comboBasedEstimatedMissCount,
        scoreBasedEstimatedMissCount,
        aimEstimatedSliderBreaks,
        speedEstimatedSliderBreaks,
    };
}

/**
 * Infers accuracy in `[0, 1]` from judgement counts using either Classic (300/100/50 only)
 * or lazer (including 150-point slider tails and 30-point slider large ticks) weighting.
 */
function inferAccuracy(
    classic: boolean,
    totalHits: number,
    greats: number,
    oks: number,
    mehs: number,
    sliderTailHits: number,
    sliderCount: number,
    largeTickHits: number,
    largeTickMisses: number,
): number {
    if (classic)
        return totalHits > 0 ? (300 * greats + 100 * oks + 50 * mehs) / (300 * totalHits) : 1;

    const totalLargeTicks = largeTickHits + largeTickMisses;
    const num = 300 * greats + 100 * oks + 50 * mehs + 150 * sliderTailHits + 30 * largeTickHits;
    const den = 300 * totalHits + 150 * sliderCount + 30 * totalLargeTicks;
    return den > 0 ? num / den : 1;
}

/**
 * Computes the aim PP component, including slider-drop attenuation against `sliderFactor`,
 * map-length bonus, miss + sliderbreak penalty, Blinds/Traceable bonuses, and linear accuracy scaling.
 */
function computeAimValue(
    attrs: OsuDifficultyAttributes,
    mods: ResolvedMods,
    usingClassicSliderAcc: boolean,
    accuracy: number,
    scoreMaxCombo: number,
    totalHits: number,
    totalImperfectHits: number,
    countSliderEndsDropped: number,
    countSliderTickMiss: number,
    effectiveMissCount: number,
    aimEstimatedSliderBreaks: number,
): number {
    if (hasMod(mods, ModFlag.AP))
        return 0;

    let aimDifficulty = attrs.aimDifficulty;

    // Interpolate aimDifficulty down toward aimNoSliders (via sliderFactor) as difficult sliders are dropped.
    if (attrs.sliderCount > 0 && attrs.aimDifficultSliderCount > 0) {
        let estDropped = clamp(
            countSliderEndsDropped + countSliderTickMiss,
            0,
            attrs.aimDifficultSliderCount,
        );

        if (usingClassicSliderAcc) {
            estDropped = clamp(
                Math.min(totalImperfectHits, attrs.maxCombo - scoreMaxCombo),
                0,
                attrs.aimDifficultSliderCount,
            );
        }

        const sliderNerf =
            (1 - attrs.sliderFactor) * pow(1 - estDropped / attrs.aimDifficultSliderCount, 3) +
            attrs.sliderFactor;

        aimDifficulty *= sliderNerf;
    }

    let aimValue = osuDifficultyToPerformance(aimDifficulty);
    const lengthBonus =
        0.95 +
        0.35 * Math.min(1, totalHits / 2000) +
        (totalHits > 2000 ? Math.log10(totalHits / 2000) * 0.5 : 0);

    aimValue *= lengthBonus;

    if (effectiveMissCount > 0) {
        const relevantMisses = Math.min(
            effectiveMissCount + aimEstimatedSliderBreaks,
            totalImperfectHits + countSliderTickMiss,
        );
        aimValue *= missPenalty(relevantMisses, attrs.aimDifficultStrainCount);
    }

    if (hasMod(mods, ModFlag.BL)) {
        aimValue *=
            1.3 +
            totalHits *
            (0.0016 / (1 + 2 * effectiveMissCount)) *
            pow(accuracy, 16) *
            (1 - 0.003 * attrs.drainRate * attrs.drainRate);
    } else if (hasMod(mods, ModFlag.TC))
        aimValue *= 1 + traceableBonus(attrs.approachRate, attrs.sliderFactor);

    return aimValue * accuracy;
}

/**
 * Computes the speed PP component from harmonic speed difficulty, miss + sliderbreak penalty,
 * high-deviation mashing nerf, and Gaussian hit-rate accuracy scaling (`erf(effHitWindow / σ)^2`).
 */
function computeSpeedValue(
    attrs: OsuDifficultyAttributes,
    mods: ResolvedMods,
    totalImperfectHits: number,
    countSliderTickMiss: number,
    effectiveMissCount: number,
    speedEstimatedSliderBreaks: number,
    speedDeviation: number | undefined,
): number {
    if (hasMod(mods, ModFlag.RX) || speedDeviation === undefined)
        return 0;

    let speedValue = harmonicToPerformance(attrs.speedDifficulty);

    if (effectiveMissCount > 0) {
        const relevantMisses = Math.min(
            effectiveMissCount + speedEstimatedSliderBreaks,
            totalImperfectHits + countSliderTickMiss,
        );
        speedValue *= missPenalty(relevantMisses, attrs.speedDifficultStrainCount);
    }

    if (hasMod(mods, ModFlag.BL))
        speedValue *= 1.12;

    speedValue *= speedHighDeviationNerf(attrs.speedDifficulty, speedDeviation);

    const effHitWindow = 20 * pow(4 / attrs.speedDifficulty, 0.35);
    const effAcc = erf(effHitWindow / speedDeviation);

    return speedValue * pow(effAcc, 2);
}

/**
 * Computes the accuracy PP component based on OD, non-slider (or circle+slider in lazer/SV2)
 * accuracy raised to the 24th power, object-count scaling, and Blinds/Traceable bonuses.
 */
function computeAccuracyValue(
    attrs: OsuDifficultyAttributes,
    mods: ResolvedMods,
    usingClassicSliderAcc: boolean,
    usingScoreV2: boolean,
    totalHits: number,
    countGreat: number,
    countOk: number,
    countMeh: number,
): number {
    if (hasMod(mods, ModFlag.RX))
        return 0;

    // Classic mode ignores slider head timing, so only hit circles count toward accuracy PP.
    let accObjects = attrs.hitCircleCount;
    if (!usingClassicSliderAcc || usingScoreV2)
        accObjects += attrs.sliderCount;

    let betterAcc = 0;
    if (accObjects > 0) {
        betterAcc =
            ((countGreat - Math.max(totalHits - accObjects, 0)) * 6 + countOk * 2 + countMeh) /
            (accObjects * 6);
    }

    if (betterAcc < 0)
        betterAcc = 0;

    let accValue = pow(1.52163, attrs.overallDifficulty) * pow(betterAcc, 24) * 2.83;
    accValue *=
        accObjects < 1000 ? pow(accObjects / 1000, 0.3) : pow(accObjects / 1000, 0.1);

    if (hasMod(mods, ModFlag.BL))
        accValue *= 1.14;
    else if (hasMod(mods, ModFlag.TC))
        accValue *= 1 + 0.08 * unlerp(attrs.approachRate, 11.5, 10);

    return accValue;
}

/**
 * Computes the reading PP component from harmonic reading difficulty, miss penalty
 * (including aim-estimated sliderbreaks), and cubic accuracy scaling (`accuracy^3`).
 */
function computeReadingValue(
    attrs: OsuDifficultyAttributes,
    accuracy: number,
    effectiveMissCount: number,
    aimEstimatedSliderBreaks: number,
): number {
    let readingValue = harmonicToPerformance(attrs.readingDifficulty);

    if (effectiveMissCount > 0) {
        readingValue *= missPenalty(
            effectiveMissCount + aimEstimatedSliderBreaks,
            attrs.readingDifficultNoteCount,
        );
    }

    return readingValue * pow(accuracy, 3);
}

/**
 * Computes the Flashlight (`FL`) PP component with miss penalty, sub-linear combo scaling
 * (`(scoreMaxCombo / maxCombo)^0.8`), and accuracy scaling (`0.5 + accuracy / 2`).
 */
function computeFlashlightValue(
    attrs: OsuDifficultyAttributes,
    mods: ResolvedMods,
    accuracy: number,
    scoreMaxCombo: number,
    totalHits: number,
    effectiveMissCount: number,
): number {
    if (!hasMod(mods, ModFlag.FL))
        return 0;

    if (attrs.flashlightDifficulty === undefined)
        throw new Error("flashlightDifficulty is required when Flashlight mod is active.");

    let flValue = flashlightToPerformance(attrs.flashlightDifficulty);

    if (effectiveMissCount > 0) {
        flValue *=
            0.97 *
            pow(1 - pow(effectiveMissCount / totalHits, 0.775), pow(effectiveMissCount, 0.875));
    }

    const comboScaling =
        attrs.maxCombo <= 0 ? 1 : Math.min(pow(scoreMaxCombo, 0.8) / pow(attrs.maxCombo, 0.8), 1);

    return flValue * comboScaling * (0.5 + accuracy / 2);
}

/**
 * Estimates misses (including sliderbreaks) from `scoreMaxCombo` relative to the full-combo threshold.
 *
 * In Classic mode, allows a slider-factor-dependent margin of dropped slider ends and caps extra
 * breaks by both `totalImperfectHits` and `floor((maxCombo - scoreMaxCombo) / 2)`. In lazer mode,
 * uses exact dropped slider ends and caps by `countSliderTickMiss + countMiss`.
 */
function computeComboBasedMissCount(
    attrs: OsuDifficultyAttributes,
    usingClassicSliderAcc: boolean,
    scoreMaxCombo: number,
    countMiss: number,
    totalImperfectHits: number,
    countSliderEndsDropped: number,
    countSliderTickMiss: number,
): number {
    if (attrs.sliderCount <= 0)
        return countMiss;

    let missCount = countMiss;

    if (usingClassicSliderAcc) {
        const likelyMissedEnds =
            0.04 + 0.06 * pow(Math.min(attrs.aimTopWeightedSliderFactor, 1), 2);
        const fcThreshold =
            attrs.maxCombo - Math.min(4 + likelyMissedEnds * attrs.sliderCount, attrs.sliderCount);

        if (scoreMaxCombo < fcThreshold)
            missCount = fcThreshold / Math.max(1, scoreMaxCombo);

        missCount = Math.min(missCount, totalImperfectHits);

        const maxSliderBreaks = Math.min(attrs.sliderCount, ((attrs.maxCombo - scoreMaxCombo) / 2) | 0);
        if (missCount - countMiss > maxSliderBreaks)
            missCount = countMiss + maxSliderBreaks;
    } else {
        const fcThreshold = attrs.maxCombo - countSliderEndsDropped;
        if (scoreMaxCombo < fcThreshold)
            missCount = fcThreshold / Math.max(1, scoreMaxCombo);

        missCount = Math.min(missCount, countSliderTickMiss + countMiss);
    }

    return missCount;
}

/**
 * Estimates how many non-miss mistakes (`100`s and `50`s) in a Classic score were sliderbreaks
 * rather than simple timing inaccuracies.
 *
 * Scales `effectiveMissCount * topWeightedSliderFactor` by a smoothstep ramp over `[1, 2]` misses,
 * a small-sample adjustment factor, and a sigmoid over missed combo percentage (`center = 0.33`)
 * so high-combo plays with stray 100s are not over-penalized.
 */
function computeEstimatedSliderBreaks(
    topWeightedSliderFactor: number,
    maxCombo: number,
    usingClassicSliderAcc: boolean,
    scoreMaxCombo: number,
    countOk: number,
    countMeh: number,
    effectiveMissCount: number,
): number {
    const nonMissMistake = countOk + countMeh;
    if (!usingClassicSliderAcc || nonMissMistake === 0 || maxCombo <= 0)
        return 0;

    const missedComboPct = 1 - scoreMaxCombo / maxCombo;
    let estBreaks = Math.min(nonMissMistake, effectiveMissCount * topWeightedSliderFactor);
    const adj = (nonMissMistake - estBreaks + 4.5) / (nonMissMistake + 4);

    estBreaks *= smoothstep(effectiveMissCount, 1, 2);
    return estBreaks * adj * sigmoid(missedComboPct, 0.33, 15);
}

/**
 * Infers the player's tapping timing standard deviation (ms) on speed-relevant notes.
 *
 * Concentrates misses/50s/100s onto `speedNoteCount` (plus 10% of remaining notes), applies a 99%
 * Wilson score lower bound on the 300-vs-100 ratio, inverts the truncated normal distribution
 * (`erfInv`) to recover `σ`, and blends in uniform variance over `[okHitWindow, mehHitWindow]`
 * for any 50 judgements.
 *
 * @returns Estimated tapping standard deviation in ms, or `undefined` if no successful speed hits exist.
 */
function computeSpeedDeviation(
    attrs: OsuDifficultyAttributes,
    totalHits: number,
    totalSuccessfulHits: number,
    countOk: number,
    countMeh: number,
    countMiss: number,
): number | undefined {
    if (totalSuccessfulHits === 0 || attrs.greatHitWindow <= 0)
        return undefined;

    // Pessimistically attribute misses, 50s, then 100s to the speed-relevant portion of the map.
    const speedNoteCount = attrs.speedNoteCount + (totalHits - attrs.speedNoteCount) * 0.1;
    const relMiss = Math.min(countMiss, speedNoteCount);
    const relMeh = Math.min(countMeh, speedNoteCount - relMiss);
    const relOk = Math.min(countOk, speedNoteCount - relMiss - relMeh);
    const relGreat = Math.max(0, speedNoteCount - relMiss - relMeh - relOk);

    if (relGreat + relOk + relMeh <= 0)
        return undefined;

    // 99% Wilson lower bound on the probability of hitting a 300 given a 300 or 100.
    const z2 = WILSON_Z * WILSON_Z;
    const n = Math.max(1, relGreat + relOk);
    const p = relGreat / n;
    const pLower = Math.min(
        p,
        (n * p + z2 / 2) / (n + z2) -
        (WILSON_Z / (n + z2)) * Math.sqrt(n * p * (1 - p) + z2 / 4),
    );

    // Invert truncated Gaussian on [-okHitWindow, +okHitWindow], falling back to uniform σ for tiny pLower.
    let deviation = attrs.okHitWindow / Math.sqrt(3);
    if (pLower > 0.01) {
        deviation = attrs.greatHitWindow / (SQRT2 * erfInv(pLower));
        const okTail =
            (Math.sqrt(2 / Math.PI) *
                attrs.okHitWindow *
                Math.exp(-0.5 * pow(attrs.okHitWindow / deviation, 2))) /
            (deviation * erf(attrs.okHitWindow / (SQRT2 * deviation)));
        deviation *= Math.sqrt(1 - okTail);
    }

    // Variance of a uniform distribution over [okHitWindow, mehHitWindow] for 50 judgements.
    const mehVar =
        (attrs.mehHitWindow * attrs.mehHitWindow +
            attrs.okHitWindow * attrs.mehHitWindow +
            attrs.okHitWindow * attrs.okHitWindow) /
        3;

    return Math.sqrt(
        ((relGreat + relOk) * pow(deviation, 2) + relMeh * mehVar) / (relGreat + relOk + relMeh),
    );
}

/**
 * Logarithmic miss penalty multiplier shared across aim, speed, and reading PP.
 *
 * Scales down gently on maps with many difficult strains (`difficultStrainCount`) and harshly
 * on short spike maps.
 */
function missPenalty(missCount: number, difficultStrainCount: number): number {
    return 0.93 / (missCount / (4 * Math.log(Math.max(1, difficultStrainCount))) + 1);
}

/**
 * Computes the Traceable (`TC`) aim PP bonus from effective AR and `sliderFactor`
 * (rewarding low AR and circle-heavy maps where missing approach circles is harder to read).
 */
function traceableBonus(ar: number, sliderFactor: number): number {
    const sf6 = pow(sliderFactor, 6);
    const highArFactor = 0.5 + sf6 / 2;

    let bonus = 0.0275 + 0.025 * (12 - Math.max(ar, 7)) * highArFactor;

    if (ar < 7)
        bonus += 0.025 * (7 - Math.max(ar, 0)) * sf6;
    if (ar < 0)
        bonus += 0.025 * (1 - pow(1.5, ar)) * sf6;

    return bonus;
}

/**
 * Softly caps speed PP logarithmically when `speedDeviation` exceeds ~22 ms (preventing mashed
 * high-BPM scores with poor UR from earning full speed PP).
 */
function speedHighDeviationNerf(speedDifficulty: number, speedDeviation: number): number {
    const speedVal = harmonicToPerformance(speedDifficulty);
    const cutoff = 100 + 220 * pow(22 / speedDeviation, 6.5);

    if (speedVal <= cutoff)
        return 1;

    const scale = 50;
    let adjusted = scale * (Math.log((speedVal - cutoff) / scale + 1) + cutoff / scale);
    const amount = 1 - unlerp(speedDeviation, 22, 27);
    adjusted = lerp(adjusted, speedVal, amount);

    return adjusted / speedVal;
}
