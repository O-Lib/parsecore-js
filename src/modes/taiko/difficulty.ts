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
    computeStrainDifficulty,
    countWeightStrains,
    snapshotStrainPeaks
} from "../../core/accumulators/strain-series";
import {pNorm, pow, unlerp} from "../../core/math";
import {hasMod, ModFlag, type ModInput, type ResolvedMods, resolveMods} from "../../core/mods";
import type {BeatmapData} from "../../core/types";
import {evaluateTaikoStamina} from "./evaluators";
import {prepareTaikoBeatmap, type TaikoPreparedBundle} from "./prepare";
import {buildTaikoDifficultySeries} from "./preprocess";
import {
    createTaikoColourState,
    createTaikoReadingState,
    createTaikoRhythmState,
    createTaikoStaminaState,
    stepTaikoColour,
    stepTaikoReading,
    stepTaikoRhythm,
    stepTaikoStamina,
    type TaikoDecaySkillState,
    type TaikoReadingSkillState,
    type TaikoStaminaSkillState
} from "./skills";
import type {TaikoDifficultyAttributes, TaikoStrains} from "./types";

const DIFFICULTY_MULTIPLIER = 0.084375;
const RHYTHM_SKILL_MULTIPLIER = 0.77 * DIFFICULTY_MULTIPLIER;
const READING_SKILL_MULTIPLIER = 0.1 * DIFFICULTY_MULTIPLIER;
const COLOUR_SKILL_MULTIPLIER = 0.375 * DIFFICULTY_MULTIPLIER;
const STAMINA_SKILL_MULTIPLIER = 0.445 * DIFFICULTY_MULTIPLIER;

/**
 * Calculates full osu!taiko star rating and difficulty attributes for a beatmap.
 *
 * @param beatmap - Parsed beatmap data (native osu!taiko or converted from another mode).
 * @param mods - Optional mod specification or pre-resolved mod state.
 * @returns Computed {@link TaikoDifficultyAttributes}.
 */
export function calculateTaikoDifficulty(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): TaikoDifficultyAttributes {
    const resolved = isResolvedMods(mods) ? mods : resolveMods(mods, "taiko");
    const bundle = prepareTaikoBeatmap(beatmap, resolved);
    const map = bundle.map;

    if (map.count === 0)
        return createEmptyTaikoAttributes(bundle, resolved);

    const series = buildTaikoDifficultySeries(map, resolved.clockRate, bundle.greatWindow);
    const rhythm = createTaikoRhythmState();
    const reading = createTaikoReadingState();
    const colour = createTaikoColourState();
    const stamina = createTaikoStaminaState(false, map.isOsuConvert);
    const monoStamina = createTaikoStaminaState(true, map.isOsuConvert);

    for (let i = 0; i < series.count; i++) {
        const rawStamina = evaluateTaikoStamina(series, i);
        stepTaikoRhythm(rhythm, series, i, rawStamina);
        stepTaikoReading(reading, series, i);
        stepTaikoColour(colour, series, i);
        stepTaikoStamina(stamina, series, i, rawStamina);
        stepTaikoStamina(monoStamina, series, i, rawStamina);
    }

    return buildTaikoDifficultyAttributes(
        bundle,
        resolved,
        rhythm,
        reading,
        colour,
        stamina,
        monoStamina,
        map.maxCombo
    );
}

/**
 * Computes per-section (`400` ms) peak strain curves for all five osu!taiko skills.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Optional mod specification or pre-resolved mod state.
 * @returns Peak strain arrays for rhythm, reading, colour, stamina, and single-colour stamina.
 */
export function calculateTaikoStrains(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): TaikoStrains {
    const resolved = isResolvedMods(mods) ? mods : resolveMods(mods, "taiko");
    const bundle = prepareTaikoBeatmap(beatmap, resolved);
    const map = bundle.map;

    if (map.count === 0) {
        return {
            mode: "taiko",
            sectionLength: 400,
            rhythm: new Float64Array(0),
            reading: new Float64Array(0),
            colour: new Float64Array(0),
            stamina: new Float64Array(0),
            singleColourStamina: new Float64Array(0)
        };
    }

    const series = buildTaikoDifficultySeries(map, resolved.clockRate, bundle.greatWindow);
    const rhythm = createTaikoRhythmState();
    const reading = createTaikoReadingState();
    const colour = createTaikoColourState();
    const stamina = createTaikoStaminaState(false, map.isOsuConvert);
    const monoStamina = createTaikoStaminaState(true, map.isOsuConvert);

    for (let i = 0; i < series.count; i++) {
        const rawStamina = evaluateTaikoStamina(series, i);
        stepTaikoRhythm(rhythm, series, i, rawStamina);
        stepTaikoReading(reading, series, i);
        stepTaikoColour(colour, series, i);
        stepTaikoStamina(stamina, series, i, rawStamina);
        stepTaikoStamina(monoStamina, series, i, rawStamina);
    }

    return {
        mode: "taiko",
        sectionLength: 400,
        rhythm: snapshotStrainPeaks(rhythm.series),
        reading: snapshotStrainPeaks(reading.series),
        colour: snapshotStrainPeaks(colour.series),
        stamina: snapshotStrainPeaks(stamina.series),
        singleColourStamina: snapshotStrainPeaks(monoStamina.series)
    };
}

/**
 * Aggregates accumulated osu!taiko skill states into {@link TaikoDifficultyAttributes}.
 *
 * Shared by both full-map calculation and incremental gradual snapshots.
 */
export function buildTaikoDifficultyAttributes(
    bundle: TaikoPreparedBundle,
    mods: ResolvedMods,
    rhythm: TaikoDecaySkillState,
    reading: TaikoReadingSkillState,
    colour: TaikoDecaySkillState,
    stamina: TaikoStaminaSkillState,
    monoStamina: TaikoStaminaSkillState,
    maxCombo: number
): TaikoDifficultyAttributes {
    const isRelax = hasMod(mods, ModFlag.RX);
    const isOsuConvert = bundle.map.isOsuConvert;

    // Step 1: Compute per-skill difficulty values and cross-skill scaling factors.
    const staminaDiffVal = computeStrainDifficulty(stamina.series);
    const rhythmSkill = computeStrainDifficulty(rhythm.series) * RHYTHM_SKILL_MULTIPLIER;
    const readingSkill = computeStrainDifficulty(reading.series) * READING_SKILL_MULTIPLIER;
    const colourSkill = computeStrainDifficulty(colour.series) * COLOUR_SKILL_MULTIPLIER;
    const staminaSkill = staminaDiffVal * STAMINA_SKILL_MULTIPLIER;
    const monoStaminaSkill = computeStrainDifficulty(monoStamina.series) * STAMINA_SKILL_MULTIPLIER;

    const monoStaminaFactor = staminaSkill === 0 ? 1 : pow(monoStaminaSkill / staminaSkill, 5);
    const staminaTopStrains = countWeightStrains(stamina.series, staminaDiffVal);

    const patternMultiplier = pow(staminaSkill * colourSkill, 0.1);
    const strainLengthBonus = 1 + 0.15 * unlerp(staminaTopStrains, 1000, 1555);

    // Step 2: Combine aligned section/object strains into overall rating and consistency factor.
    const {combinedRating, consistencyFactor} = computeCombinedDifficulty(
        rhythm,
        reading,
        colour,
        stamina,
        patternMultiplier,
        strainLengthBonus,
        isRelax,
        isOsuConvert
    );

    // Apply osu!taiko's logarithmic star-rating rescaling curve.
    let starRating = combinedRating * 1.4;
    if (starRating >= 0)
        starRating = 10.43 * Math.log(starRating / 8 + 1);

    // Step 3: Proportionally attribute final star rating back onto individual skill breakdown fields.
    const totalSkills = rhythmSkill + readingSkill + colourSkill + staminaSkill;
    const skillRating = totalSkills === 0 ? 0 : starRating / totalSkills;
    const rhythmDifficulty = rhythmSkill * skillRating;
    const readingDifficulty = readingSkill * skillRating;
    const colourDifficulty = colourSkill * skillRating;
    const staminaDifficulty = staminaSkill * skillRating;
    const mechanicalDifficulty = colourDifficulty + staminaDifficulty;

    const clockRate = mods.clockRate;

    return {
        mode: "taiko",
        mods: mods.applied,
        clockRate,
        starRating,
        maxCombo,
        mechanicalDifficulty,
        rhythmDifficulty,
        readingDifficulty,
        colourDifficulty,
        staminaDifficulty,
        monoStaminaFactor,
        consistencyFactor,
        staminaTopStrains,
        greatHitWindow: bundle.greatWindow / clockRate,
        okHitWindow: bundle.okWindow / clockRate,
        isConvert: bundle.map.isConvert
    };
}

/**
 * Combines aligned skill strains across both 400 ms sections (yielding `combinedRating`) and
 * individual difficulty objects (yielding `consistencyFactor` = mean / top-5% mean).
 */
function computeCombinedDifficulty(
    rhythm: TaikoDecaySkillState,
    reading: TaikoReadingSkillState,
    colour: TaikoDecaySkillState,
    stamina: TaikoStaminaSkillState,
    patternMultiplier: number,
    strainLengthBonus: number,
    isRelax: boolean,
    isOsuConvert: boolean
): { combinedRating: number; consistencyFactor: number } {
    const rPeaks = snapshotStrainPeaks(rhythm.series);
    const dPeaks = snapshotStrainPeaks(reading.series);
    const cPeaks = snapshotStrainPeaks(colour.series);
    const sPeaks = snapshotStrainPeaks(stamina.series);

    const peaks = combineAlignedStrains(
        rPeaks,
        dPeaks,
        cPeaks,
        sPeaks,
        cPeaks.length,
        patternMultiplier,
        strainLengthBonus,
        isRelax,
        isOsuConvert
    );

    if (peaks.length === 0)
        return {combinedRating: 0, consistencyFactor: 0};

    peaks.sort();

    // Sum combined section peaks from highest to lowest with 0.9 geometric decay.
    let difficulty = 0;
    let weight = 1;
    for (let i = peaks.length - 1; i >= 0; i--) {
        difficulty += peaks[i] * weight;
        weight *= 0.9;
    }

    const objLen = colour.series.objectCount;
    const objStrains = combineAlignedStrains(
        rhythm.series.objectStrains,
        reading.series.objectStrains,
        colour.series.objectStrains,
        stamina.series.objectStrains,
        objLen,
        patternMultiplier,
        strainLengthBonus,
        isRelax,
        isOsuConvert
    );

    if (objStrains.length === 0)
        return {combinedRating: 0, consistencyFactor: 0};

    let totalSum = 0;
    for (let i = 0; i < objStrains.length; i++)
        totalSum += objStrains[i];

    objStrains.sort();

    // Top 5% (`floor(1 + N / 20)`) average sets the reference peak for consistencyFactor.
    const topCount = (1 + objStrains.length / 20) | 0;
    let topSum = 0;
    for (let i = objStrains.length - 1; i >= objStrains.length - topCount; i--)
        topSum += objStrains[i];

    const topAvg = topSum / topCount;
    return {
        combinedRating: difficulty,
        consistencyFactor: totalSum / (topAvg * objStrains.length)
    };
}

/**
 * Element-wise blends aligned rhythm, reading, colour, and stamina arrays via nested p-norms
 * (`L2(L1.5(colour, stamina), rhythm, reading)`), applying Relax and osu!-convert adjustments
 * and filtering out zero entries.
 */
function combineAlignedStrains(
    rhythmArr: Float64Array,
    readingArr: Float64Array,
    colourArr: Float64Array,
    staminaArr: Float64Array,
    length: number,
    patternMultiplier: number,
    strainLengthBonus: number,
    isRelax: boolean,
    isOsuConvert: boolean
): Float64Array {
    const out = new Float64Array(length);
    const staminaDiv = isOsuConvert || isRelax ? 1.5 : 1;
    let count = 0;

    for (let i = 0; i < length; i++) {
        const rhythmPeak = rhythmArr[i] * RHYTHM_SKILL_MULTIPLIER * patternMultiplier;
        const readingPeak = readingArr[i] * READING_SKILL_MULTIPLIER;
        const colourPeak = isRelax ? 0 : colourArr[i] * COLOUR_SKILL_MULTIPLIER;

        let staminaPeak = staminaArr[i] * STAMINA_SKILL_MULTIPLIER * strainLengthBonus;
        staminaPeak /= staminaDiv;

        const peak = pNorm(2, pNorm(1.5, colourPeak, staminaPeak), rhythmPeak, readingPeak);
        if (peak > 0)
            out[count++] = peak;
    }

    return out.subarray(0, count);
}

/** Returns zeroed {@link TaikoDifficultyAttributes} with clock-adjusted hit windows for empty maps. */
function createEmptyTaikoAttributes(
    bundle: TaikoPreparedBundle,
    mods: ResolvedMods
): TaikoDifficultyAttributes {
    const clockRate = mods.clockRate;
    return {
        mode: "taiko",
        mods: mods.applied,
        clockRate,
        starRating: 0,
        maxCombo: 0,
        mechanicalDifficulty: 0,
        rhythmDifficulty: 0,
        readingDifficulty: 0,
        colourDifficulty: 0,
        staminaDifficulty: 0,
        monoStaminaFactor: 0,
        consistencyFactor: 0,
        staminaTopStrains: 0,
        greatHitWindow: bundle.greatWindow / clockRate,
        okHitWindow: bundle.okWindow / clockRate,
        isConvert: bundle.map.isConvert
    };
}

/** Type guard distinguishing a pre-resolved {@link ResolvedMods} object from raw {@link ModInput}. */
function isResolvedMods(input: ModInput | ResolvedMods | undefined): input is ResolvedMods {
    return typeof input === "object" && input !== null && !Array.isArray(input) && "bits" in input;
}