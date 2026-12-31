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

import {
    countWeightedHarmonic,
    harmonicToPerformance,
} from "../../core/accumulators/harmonic-series";
import {snapshotStrainPeaks} from "../../core/accumulators/strain-series";
import {clamp, pNorm, pow} from "../../core/math";
import {hasMod, ModFlag, type ModInput, type ResolvedMods, resolveMods} from "../../core/mods";
import {mapRange, unmapRange} from "../../core/scaling";
import type {BeatmapData} from "../../core/types";
import {OSU_PREEMPT_MAX, OSU_PREEMPT_MID, OSU_PREEMPT_MIN} from "../../core/windows";
import {buildOsuDifficultySeries} from "./difficulty-objects";
import {
    computeLegacyPeppyStars,
    computeNestedScorePerObject,
    simulateMaxLegacyComboScore,
} from "./legacy-score";
import {type OsuPreparedBundle, prepareOsuBeatmap} from "./prepare";
import {
    computeOsuAimDifficulty,
    computeOsuFlashlightDifficulty,
    countAimDifficultSliders,
    countAimTopWeightedSliders,
    countAimTopWeightedStrains,
    countReadingDifficultNotes,
    countSpeedRelevantObjects,
    countSpeedTopWeightedSliders,
    createOsuAimState,
    createOsuFlashlightState,
    createOsuReadingState,
    createOsuSpeedState,
    evaluateOsuReading,
    evaluateOsuSpeed,
    flashlightToPerformance,
    type OsuAimState,
    type OsuFlashlightState,
    type OsuReadingState,
    type OsuSpeedState,
    stepOsuAim,
    stepOsuFlashlight,
    stepOsuReading,
    stepOsuSpeed,
} from "./skills";
import type {OsuDifficultyAttributes, OsuStrains} from "./types";

/** Global multiplier applied to the combined osu!standard performance norm. */
export const OSU_PERFORMANCE_BASE_MULTIPLIER = 1.12;
/** Lp norm exponent (`1.1`) used to combine osu!standard skill components in SR and PP. */
export const OSU_PERFORMANCE_NORM_EXPONENT = 1.1;

/**
 * Converts an osu!standard aim difficulty rating to base performance units (`4 * rating^3`).
 */
export function osuDifficultyToPerformance(rating: number): number {
    return 4 * pow(rating, 3);
}

/**
 * Combines reading and Flashlight performance values into a single cognition component.
 *
 * Scales Flashlight by `clamp(flashlight / reading, 0.25, 1)` before taking the L1.1 norm so
 * low-FL / high-reading overlaps do not double-count cognition difficulty.
 *
 * @param reading - Reading performance component.
 * @param flashlight - Flashlight performance component.
 * @returns Combined cognition performance value.
 */
export function sumOsuCognition(reading: number, flashlight: number): number {
    if (reading <= 0)
        return flashlight;
    if (flashlight <= 0)
        return reading;

    return pNorm(
        OSU_PERFORMANCE_NORM_EXPONENT,
        reading,
        flashlight * clamp(flashlight / reading, 0.25, 1),
    );
}

/**
 * Calculates full osu!standard difficulty attributes (star rating, skill ratings, strain counts,
 * effective AR/OD/HP/windows, and legacy ScoreV1 metadata) for a parsed beatmap.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Optional mod specification (acronyms, bitmask, mod objects, or pre-resolved mods).
 * @returns Full {@link OsuDifficultyAttributes} for the beatmap and mod combination.
 * @example
 * ```ts
 * const attrs = calculateOsuDifficulty(beatmap, ["HD", "DT"]);
 * console.log(attrs.starRating, attrs.aimDifficulty, attrs.speedDifficulty);
 * ```
 */
export function calculateOsuDifficulty(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods,
): OsuDifficultyAttributes {
    const resolved = isResolvedMods(mods) ? mods : resolveMods(mods, "osu");
    const bundle = prepareOsuBeatmap(beatmap, resolved);
    const map = bundle.map;
    const hasFL = hasMod(resolved, ModFlag.FL);

    if (map.count === 0)
        return createEmptyOsuAttributes(bundle, resolved, hasFL);

    const series = buildOsuDifficultySeries(map, resolved.clockRate);
    const aim = createOsuAimState(resolved, true);
    const aimNoSliders = createOsuAimState(resolved, false);
    const speed = createOsuSpeedState(resolved);
    const reading = createOsuReadingState(resolved);
    const flashlight = hasFL ? createOsuFlashlightState(resolved) : undefined;

    for (let i = 0; i < series.count; i++) {
        stepOsuAim(aim, series, map, i);
        stepOsuAim(aimNoSliders, series, map, i);
        stepOsuSpeed(speed, series, i);
        stepOsuReading(reading, series, map, i);
        if (flashlight !== undefined)
            stepOsuFlashlight(flashlight, series, map, i);
    }

    const peppyStars = computeLegacyPeppyStars(beatmap);
    const nestedPerObj = computeNestedScorePerObject(map);
    const maxComboScore = simulateMaxLegacyComboScore(map, peppyStars);

    return buildOsuDifficultyAttributes(
        bundle,
        resolved,
        aim,
        aimNoSliders,
        speed,
        reading,
        flashlight,
        map.count,
        map.maxCombo,
        map.hitCircleCount,
        map.sliderCount,
        map.spinnerCount,
        map.largeTickCount,
        nestedPerObj,
        peppyStars,
        maxComboScore,
    );
}

/**
 * Calculates raw osu!standard strain arrays (aim, aim without sliders, speed, reading, and
 * optional Flashlight peaks) for graphing or analysis.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Optional mod specification (acronyms, bitmask, mod objects, or pre-resolved mods).
 * @returns {@link OsuStrains} containing typed arrays of strain values.
 */
export function calculateOsuStrains(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods,
): OsuStrains {
    const resolved = isResolvedMods(mods) ? mods : resolveMods(mods, "osu");
    const bundle = prepareOsuBeatmap(beatmap, resolved);
    const map = bundle.map;
    const hasFL = hasMod(resolved, ModFlag.FL);

    if (map.count === 0) {
        return {
            mode: "osu",
            sectionLength: 400,
            aim: new Float64Array(0),
            aimNoSliders: new Float64Array(0),
            speed: new Float64Array(0),
            reading: new Float64Array(0),
            flashlight: hasFL ? new Float64Array(0) : undefined,
        };
    }

    const series = buildOsuDifficultySeries(map, resolved.clockRate);
    const aim = createOsuAimState(resolved, true);
    const aimNoSliders = createOsuAimState(resolved, false);
    const speed = createOsuSpeedState(resolved);
    const reading = createOsuReadingState(resolved);
    const flashlight = hasFL ? createOsuFlashlightState(resolved) : undefined;

    for (let i = 0; i < series.count; i++) {
        stepOsuAim(aim, series, map, i);
        stepOsuAim(aimNoSliders, series, map, i);
        stepOsuSpeed(speed, series, i);
        stepOsuReading(reading, series, map, i);
        if (flashlight !== undefined)
            stepOsuFlashlight(flashlight, series, map, i);
    }

    return {
        mode: "osu",
        sectionLength: 400,
        aim: aim.series.objectStrains.slice(0, aim.series.objectCount),
        aimNoSliders: aimNoSliders.series.objectStrains.slice(0, aimNoSliders.series.objectCount),
        speed: speed.series.values.slice(0, speed.series.count),
        reading: reading.series.values.slice(0, reading.series.count),
        flashlight: flashlight !== undefined ? snapshotStrainPeaks(flashlight.series) : undefined,
    };
}

/**
 * Finalizes an {@link OsuDifficultyAttributes} snapshot from current skill accumulator states.
 *
 * Shared by both full-map {@link calculateOsuDifficulty} and incremental {@link createOsuGradualDifficulty}.
 */
export function buildOsuDifficultyAttributes(
    bundle: OsuPreparedBundle,
    mods: ResolvedMods,
    aim: OsuAimState,
    aimNoSliders: OsuAimState,
    speed: OsuSpeedState,
    reading: OsuReadingState,
    flashlight: OsuFlashlightState | undefined,
    totalObjects: number,
    maxCombo: number,
    hitCircleCount: number,
    sliderCount: number,
    spinnerCount: number,
    largeTickCount: number,
    nestedScorePerObject: number,
    legacyScoreBaseMultiplier: number,
    maximumLegacyComboScore: number,
): OsuDifficultyAttributes {
    // 1. Evaluate raw skill difficulties and top-weighted strain/slider counts.
    const aimDiffVal = computeOsuAimDifficulty(aim);
    const aimNoSlidersDiffVal = computeOsuAimDifficulty(aimNoSliders);
    const speedEval = evaluateOsuSpeed(speed);
    const readingEval = evaluateOsuReading(reading);

    const aimDiffStrains = countAimTopWeightedStrains(aim, aimDiffVal);
    const speedDiffStrains = countWeightedHarmonic(speed.series, speedEval.difficulty, speedEval.weightSum);
    const readingDiffNotes = countReadingDifficultNotes(reading, readingEval.difficulty, readingEval.weightSum);

    const speedNoteCount = countSpeedRelevantObjects(speed);

    // Note: osu!lazer derives aimTopWeightedSliderFactor from the sliderless aim skill.
    const aimNoSlidersTopSliders = countAimTopWeightedSliders(aimNoSliders, aimNoSlidersDiffVal);
    const aimNoSlidersDiffStrains = countAimTopWeightedStrains(aimNoSliders, aimNoSlidersDiffVal);
    const aimTopWeightedSliderFactor =
        aimNoSlidersTopSliders / Math.max(1, aimNoSlidersDiffStrains - aimNoSlidersTopSliders);

    const speedTopSliders = countSpeedTopWeightedSliders(speed, speedEval.difficulty, speedEval.weightSum);
    const speedTopWeightedSliderFactor =
        speedTopSliders / Math.max(1, speedDiffStrains - speedTopSliders);

    const aimDifficultSliderCount = countAimDifficultSliders(aim);

    // 2. Convert raw skill values into star-scale ratings and combine into overall starRating.
    const aimRating = pow(aimDiffVal, 0.63) * 0.02275;
    const aimNoSlidersRating = pow(aimNoSlidersDiffVal, 0.63) * 0.02275;
    const speedRating = Math.sqrt(speedEval.difficulty) * 0.0675;
    const readingRating = Math.sqrt(readingEval.difficulty) * 0.0675;
    const flashlightRating =
        flashlight !== undefined
            ? Math.sqrt(computeOsuFlashlightDifficulty(flashlight, totalObjects)) * 0.0675
            : undefined;

    const sliderFactor = aimDiffVal > 0 ? aimNoSlidersRating / aimRating : 1;

    const baseAimPerf = osuDifficultyToPerformance(aimRating);
    const baseSpeedPerf = harmonicToPerformance(speedRating);
    const baseReadingPerf = harmonicToPerformance(readingRating);
    const baseFlPerf = flashlightRating !== undefined ? flashlightToPerformance(flashlightRating) : 0;

    const baseCognitionPerf = sumOsuCognition(baseReadingPerf, baseFlPerf);
    const basePerf = pNorm(OSU_PERFORMANCE_NORM_EXPONENT, baseAimPerf, baseSpeedPerf, baseCognitionPerf);
    const starRating = Math.cbrt(basePerf * OSU_PERFORMANCE_BASE_MULTIPLIER);

    // 3. Derive clock-rate-adjusted hit windows, effective AR, and effective OD.
    const clockRate = mods.clockRate;
    const greatHitWindow = bundle.greatWindow / clockRate;
    const okHitWindow = bundle.okWindow / clockRate;
    const mehHitWindow = bundle.mehWindow / clockRate;
    const preempt =
        mapRange(bundle.effectiveDifficulty.ar, OSU_PREEMPT_MAX, OSU_PREEMPT_MID, OSU_PREEMPT_MIN) /
        clockRate;
    const approachRate = unmapRange(preempt, OSU_PREEMPT_MAX, OSU_PREEMPT_MID, OSU_PREEMPT_MIN);
    const overallDifficulty = (79.5 - greatHitWindow) / 6;

    return {
        mode: "osu",
        mods: mods.applied,
        clockRate,
        starRating,
        maxCombo,
        aimDifficulty: aimRating,
        aimDifficultSliderCount,
        speedDifficulty: speedRating,
        speedNoteCount,
        flashlightDifficulty: flashlightRating,
        readingDifficulty: readingRating,
        sliderFactor,
        aimTopWeightedSliderFactor,
        speedTopWeightedSliderFactor,
        aimDifficultStrainCount: aimDiffStrains,
        speedDifficultStrainCount: speedDiffStrains,
        readingDifficultNoteCount: readingDiffNotes,
        nestedScorePerObject,
        legacyScoreBaseMultiplier,
        maximumLegacyComboScore,
        hitCircleCount,
        sliderCount,
        spinnerCount,
        approachRate,
        overallDifficulty,
        drainRate: bundle.effectiveDifficulty.hp,
        greatHitWindow,
        okHitWindow,
        mehHitWindow,
        largeTickCount,
    };
}

/**
 * Constructs zero-valued {@link OsuDifficultyAttributes} for beatmaps with zero hit objects,
 * still preserving clock-adjusted AR, OD, HP, and hit windows.
 */
function createEmptyOsuAttributes(
    bundle: OsuPreparedBundle,
    mods: ResolvedMods,
    hasFL: boolean,
): OsuDifficultyAttributes {
    const clockRate = mods.clockRate;
    const greatHitWindow = bundle.greatWindow / clockRate;
    const preempt =
        mapRange(bundle.effectiveDifficulty.ar, OSU_PREEMPT_MAX, OSU_PREEMPT_MID, OSU_PREEMPT_MIN) /
        clockRate;

    return {
        mode: "osu",
        mods: mods.applied,
        clockRate,
        starRating: 0,
        maxCombo: 0,
        aimDifficulty: 0,
        aimDifficultSliderCount: 0,
        speedDifficulty: 0,
        speedNoteCount: 0,
        flashlightDifficulty: hasFL ? 0 : undefined,
        readingDifficulty: 0,
        sliderFactor: 0,
        aimTopWeightedSliderFactor: 0,
        speedTopWeightedSliderFactor: 0,
        aimDifficultStrainCount: 0,
        speedDifficultStrainCount: 0,
        readingDifficultNoteCount: 0,
        nestedScorePerObject: 0,
        legacyScoreBaseMultiplier: 0,
        maximumLegacyComboScore: 0,
        hitCircleCount: 0,
        sliderCount: 0,
        spinnerCount: 0,
        approachRate: unmapRange(preempt, OSU_PREEMPT_MAX, OSU_PREEMPT_MID, OSU_PREEMPT_MIN),
        overallDifficulty: (79.5 - greatHitWindow) / 6,
        drainRate: bundle.effectiveDifficulty.hp,
        greatHitWindow,
        okHitWindow: bundle.okWindow / clockRate,
        mehHitWindow: bundle.mehWindow / clockRate,
        largeTickCount: 0,
    };
}

/** Type guard distinguishing a pre-resolved {@link ResolvedMods} object from raw {@link ModInput}. */
function isResolvedMods(input: ModInput | ResolvedMods | undefined): input is ResolvedMods {
    return typeof input === "object" && input !== null && !Array.isArray(input) && "bits" in input;
}