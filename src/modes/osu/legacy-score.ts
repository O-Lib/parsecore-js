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

import {bankersRound, pow} from "../../core/math";
import {hasMod, ModFlag, type ResolvedMods} from "../../core/mods";
import {legacyPeppyStarMultiplier} from "../../core/scaling";
import type {BeatmapData} from "../../core/types";
import {type OsuDifficultyAttributes, OsuObjectKind, type OsuPreparedMap} from "./types";

/** Maximum legal osu!stable spinner speed (477 RPM expressed in rotations per second). */
const MAX_ROTATIONS_PER_SEC = 477 / 60;
/** Minimum spinner rotation rate (rotations per second) required for completion in legacy scoring. */
const MIN_ROTATIONS_PER_SEC = 3;

/**
 * Computes osu!stable's legacy "peppy stars" integer difficulty multiplier (`legacyScoreBaseMultiplier`).
 *
 * Drain time is computed from banker-rounded first/last hit object start times minus banker-rounded
 * break durations to match osu! C# `LegacyScoreSimulator`.
 *
 * @param beatmap - Parsed beatmap data (uses base HP/OD/CS, objects, and breaks).
 * @returns Legacy integer difficulty multiplier used in ScoreV1 combo-bonus scoring.
 */
export function computeLegacyPeppyStars(beatmap: BeatmapData): number {
    const objs = beatmap.objects;
    const objCount = objs.length;
    let drainSeconds = 0;

    if (objCount > 0) {
        let breakMs = 0;
        const breaks = beatmap.breaks;
        for (let i = 0; i < breaks.length; i++)
            breakMs += (bankersRound(breaks[i].endTime) | 0) - (bankersRound(breaks[i].startTime) | 0);

        const firstStart = bankersRound(objs[0].startTime) | 0;
        const lastStart = bankersRound(objs[objCount - 1].startTime) | 0;
        drainSeconds = ((lastStart - firstStart - breakMs) / 1000) | 0;
    }

    const d = beatmap.difficulty;
    return legacyPeppyStarMultiplier(d.hp, d.od, d.cs, objCount, drainSeconds);
}

/**
 * Computes the average legacy ScoreV1 nested score (slider heads/ends/repeats at 30 pts,
 * slider ticks at 10 pts, and maximum spinner spin bonuses) per top-level hit object.
 */
export function computeNestedScorePerObject(map: OsuPreparedMap): number {
    const n = map.count;
    if (n === 0)
        return 0;

    let bigTicks = 0;
    let smallTicks = 0;
    let spinnerScore = 0;

    for (let i = 0; i < n; i++) {
        const k = map.kind[i];
        if (k === OsuObjectKind.Slider) {
            bigTicks += 2 + map.repeats[i];
            smallTicks += map.sliderTickCount[i];
        } else if (k === OsuObjectKind.Spinner)
            spinnerScore += computeSpinnerScore(map.endTime[i] - map.startTime[i]);
    }

    return (bigTicks * 30 + smallTicks * 10 + spinnerScore) / n;
}

/**
 * Simulates the maximum achievable ScoreV1 combo-bonus score assuming a full combo with all 300s.
 *
 * Each 300 awards `(combo - 1) * (300 / 25) * peppyStars = (combo - 1) * 12 * peppyStars`
 * (truncated to int32), evaluated after all slider nested ticks for sliders and before incrementing
 * combo for circles and spinners.
 *
 * @param map - Prepared osu!standard beatmap.
 * @param peppyStars - Legacy difficulty multiplier from {@link computeLegacyPeppyStars}.
 * @returns Total simulated ScoreV1 combo score (excluding base 300s and nested tick/spinner points).
 */
export function simulateMaxLegacyComboScore(map: OsuPreparedMap, peppyStars: number): number {
    const n = map.count;
    const stepMult = 12 * peppyStars;
    let combo = 0;
    let comboScore = 0;

    for (let i = 0; i < n; i++) {
        const k = map.kind[i];
        if (k === OsuObjectKind.Slider) {
            // Sliders add all nested combo before their final 300 judgement is scored.
            combo += map.sliderComboCount[i];
            if (combo > 1)
                comboScore += ((combo - 1) * stepMult) | 0;
        } else {
            if (combo > 1)
                comboScore += ((combo - 1) * stepMult) | 0;
            combo++;
        }
    }

    return comboScore;
}

/**
 * Estimates the total number of combo breaks (misses + sliderbreaks) in a Classic ScoreV1 play
 * from its `legacyTotalScore` and `scoreMaxCombo`.
 *
 * Models the score earned during the single longest combo streak (`scoreMaxCombo`), subtracts it
 * from `legacyTotalScore` to obtain `remainingScore`, and compares against the score that would
 * have been earned if the remaining combo were held in one unbroken stretch. Splitting the
 * remaining combo into `k` equal pieces reduces quadratic combo score by ~`1/k`, so
 * `expectedRemainingScore / remainingScore` approximates the number of combo breaks, capped by
 * the combo-based upper bound.
 *
 * @param attrs - Difficulty attributes containing legacy score metadata.
 * @param mods - Resolved active mods (for ScoreV1 mod score multiplier).
 * @param legacyTotalScore - Recorded legacy ScoreV1 total score.
 * @param scoreMaxCombo - Highest combo achieved in the score.
 * @param accuracy - Score accuracy in `[0, 1]`.
 * @param countGreat - Number of 300 judgements.
 * @param countOk - Number of 100 judgements.
 * @param countMeh - Number of 50 judgements.
 * @param countMiss - Number of recorded misses.
 * @returns Score-based estimated miss count (`0` if maxCombo or score is non-positive).
 */
export function estimateLegacyScoreMisses(
    attrs: OsuDifficultyAttributes,
    mods: ResolvedMods,
    legacyTotalScore: number,
    scoreMaxCombo: number,
    accuracy: number,
    countGreat: number,
    countOk: number,
    countMeh: number,
    countMiss: number,
): number {
    if (attrs.maxCombo === 0 || legacyTotalScore <= 0)
        return 0;

    const scoreV1Mult = attrs.legacyScoreBaseMultiplier * getOsuLegacyModMultiplier(mods);
    const totalHits = countGreat + countOk + countMeh + countMiss;

    // Derive effective average combo gained per hit object from the simulated quadratic combo sum.
    const normComboScore = attrs.maximumLegacyComboScore / (12 * attrs.legacyScoreBaseMultiplier);
    const relevantComboPerObj =
        ((attrs.maxCombo - 2) * attrs.maxCombo) / Math.max(attrs.maxCombo + 2 * (normComboScore - 1), 1);

    const maxMissCount = computeMaxComboBasedMisses(
        attrs,
        scoreMaxCombo,
        countOk,
        countMeh,
        countMiss,
    );

    const scoreDuringMaxCombo = estimateScoreAtCombo(
        scoreMaxCombo,
        relevantComboPerObj,
        scoreV1Mult,
        accuracy,
        totalHits,
        countMiss,
        attrs.maxCombo,
        attrs.nestedScorePerObject,
    );

    const remainingScore = legacyTotalScore - scoreDuringMaxCombo;
    if (remainingScore <= 0)
        return maxMissCount;

    const remainingCombo = attrs.maxCombo - scoreMaxCombo;
    const expectedRemainingScore = estimateScoreAtCombo(
        remainingCombo,
        relevantComboPerObj,
        scoreV1Mult,
        accuracy,
        totalHits,
        countMiss,
        attrs.maxCombo,
        attrs.nestedScorePerObject,
    );

    const scoreBased = Math.max(expectedRemainingScore / remainingScore, 1);
    return Math.min(scoreBased, maxMissCount);
}

/**
 * Returns the legacy osu!standard ScoreV1 (or ScoreV2) mod score multiplier (`0` for RX/AP).
 */
function getOsuLegacyModMultiplier(mods: ResolvedMods): number {
    if (hasMod(mods, ModFlag.RX | ModFlag.AP))
        return 0;

    const scoreV2 = hasMod(mods, ModFlag.SV2);
    let mult = 1;

    if (hasMod(mods, ModFlag.NF))
        mult *= scoreV2 ? 1 : 0.5;
    if (hasMod(mods, ModFlag.EZ))
        mult *= 0.5;
    if (hasMod(mods, ModFlag.HT | ModFlag.DC))
        mult *= 0.3;
    if (hasMod(mods, ModFlag.HD))
        mult *= 1.06;
    if (hasMod(mods, ModFlag.HR))
        mult *= scoreV2 ? 1.1 : 1.06;
    if (hasMod(mods, ModFlag.DT | ModFlag.NC))
        mult *= scoreV2 ? 1.2 : 1.12;
    if (hasMod(mods, ModFlag.FL))
        mult *= 1.12;
    if (hasMod(mods, ModFlag.SO))
        mult *= 0.9;

    return mult;
}

/**
 * Computes maximum legacy ScoreV1 spin + bonus points for a spinner of duration `durationMs` ms,
 * assuming continuous spinning at `MAX_ROTATIONS_PER_SEC` (477 RPM).
 */
function computeSpinnerScore(durationMs: number): number {
    const seconds = durationMs / 1000;
    const totalHalfSpins = (seconds * MAX_ROTATIONS_PER_SEC * 2) | 0;
    const halfSpinsForCompletion = (seconds * MIN_ROTATIONS_PER_SEC) | 0;
    const halfSpinsBeforeBonus = halfSpinsForCompletion + 3;
    const fullSpins = (totalHalfSpins / 2) | 0;

    let bonusSpins = ((totalHalfSpins - halfSpinsBeforeBonus) / 2) | 0;
    bonusSpins = Math.max(0, bonusSpins - ((fullSpins / 2) | 0));

    return fullSpins * 100 + bonusSpins * 1000;
}

/**
 * Computes the upper bound on estimated misses allowed by `scoreMaxCombo`, imperfect hit counts,
 * and the physical sliderbreak cap (`floor((maxCombo - scoreMaxCombo) / 2)`).
 */
function computeMaxComboBasedMisses(
    attrs: OsuDifficultyAttributes,
    scoreMaxCombo: number,
    countOk: number,
    countMeh: number,
    countMiss: number,
): number {
    if (attrs.sliderCount <= 0)
        return countMiss;

    const totalImperfect = countOk + countMeh + countMiss;
    // Allow a small margin of dropped slider ends (which do not break combo) before flagging breaks.
    const likelyMissedEnds = 0.04 + 0.06 * pow(Math.min(attrs.aimTopWeightedSliderFactor, 1), 2);
    const fcThreshold = attrs.maxCombo - Math.min(4 + likelyMissedEnds * attrs.sliderCount, attrs.sliderCount);

    let misses = 0;
    if (scoreMaxCombo < fcThreshold)
        misses = pow(fcThreshold / Math.max(1, scoreMaxCombo), 2.5);

    misses = Math.min(misses, totalImperfect);

    // Every sliderbreak loses at least 2 combo (slider head/tick break + missed tail/combo reset).
    const maxSliderBreaks = Math.min(attrs.sliderCount, ((attrs.maxCombo - scoreMaxCombo) / 2) | 0);
    if (misses - countMiss > maxSliderBreaks)
        misses = countMiss + maxSliderBreaks;

    return misses;
}

/**
 * Estimates the ScoreV1 score (combo bonus + base 300s + nested points) earned across an unbroken
 * combo streak of length `combo`.
 */
function estimateScoreAtCombo(
    combo: number,
    relevantComboPerObj: number,
    scoreV1Mult: number,
    accuracy: number,
    totalHits: number,
    countMiss: number,
    maxCombo: number,
    nestedScorePerObj: number,
): number {
    // Arithmetic series sum of per-object combo weights across `estObjects` consecutive objects.
    const estObjects = combo / relevantComboPerObj - 1;
    let comboScore =
        relevantComboPerObj > 0
            ? ((2 * (relevantComboPerObj - 1) + (estObjects - 1) * relevantComboPerObj) * estObjects) / 2
            : 0;

    comboScore *= accuracy * 12 * scoreV1Mult;

    const objectsHit = ((totalHits - countMiss) * combo) / maxCombo;
    const nonComboScore = (300 + nestedScorePerObj) * accuracy * objectsHit;

    return comboScore + nonComboScore;
}