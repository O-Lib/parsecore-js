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
    createHarmonicSeries,
    evaluateHarmonic,
    type HarmonicResult,
    type HarmonicSeries,
    pushHarmonicValue,
} from "../../core/accumulators/harmonic-series";
import {
    createStrainSeries,
    pushStrainSample,
    type StrainSeries,
    snapshotStrainPeaks,
} from "../../core/accumulators/strain-series";
import {
    countTopVariableStrains,
    createVariableStrainSeries,
    pushVariableStrain,
    type VariableStrainSeries,
    visitVariablePeaks,
} from "../../core/accumulators/variable-strain";
import {bankersRound, clamp, lerp, pNorm, pow, sigmoid, sigmoidExp, unlerp} from "../../core/math";
import {hasMod, ModFlag, type ResolvedMods} from "../../core/mods";
import type {OsuDifficultySeries} from "./difficulty-objects";
import {
    evaluateAgility,
    evaluateFlashlight,
    evaluateFlowAim,
    evaluateReading,
    evaluateRhythm,
    evaluateSnapAim,
    evaluateSpeed,
} from "./evaluators";
import {OsuObjectKind, type OsuPreparedMap} from "./types";

/** Duration in ms at the start of the aim peak series subject to reduced-section ramp-up. */
const AIM_REDUCED_TIME = 4000;
/** Starting multiplier applied to the earliest aim peak chunk before ramping to `1.0`. */
const AIM_REDUCED_BASELINE = 0.727;
/** Sub-chunk length in ms used when subdividing early variable-length aim peaks for ramp-up. */
const AIM_CHUNK_SIZE = 20;
/** Duration in ms from the first object during which reading strains ramp up logarithmically. */
const READING_RAMP_DURATION = 60000;
/** Default Magnetised (`MG`) attraction strength used to scale aim/reading/FL difficulty. */
const DEFAULT_MAGNETISED_STRENGTH = 0.5;
/** Default Deflate (`DF`) initial circle scale factor used for Flashlight scaling. */
const DEFAULT_DEFLATE_START_SCALE = 2;

/** Mutable accumulator state for the osu!standard Aim skill (either with or without sliders). */
export interface OsuAimState {
    readonly includeSliders: boolean;
    readonly isAutopilot: boolean;
    readonly isTouchDevice: boolean;
    readonly isRelax: boolean;
    readonly magnetisedFactor: number;
    readonly series: VariableStrainSeries;
    currentStrain: number;
    sliderStrains: Float64Array;
    sliderCount: number;
}

/** Mutable accumulator state for the osu!standard Speed (tapping + rhythm) skill. */
export interface OsuSpeedState {
    readonly isRelax: boolean;
    readonly isAutopilot: boolean;
    readonly series: HarmonicSeries;
    currentStrain: number;
    sliderStrains: Float64Array;
    sliderCount: number;
}

/** Mutable accumulator state for the osu!standard Reading skill. */
export interface OsuReadingState {
    readonly hasHidden: boolean;
    readonly isTouchDevice: boolean;
    readonly isRelax: boolean;
    readonly isAutopilot: boolean;
    readonly magnetisedFactor: number;
    readonly series: HarmonicSeries;
    currentStrain: number;
    reducedNoteCount: number;
    reducedDeadline: number;
    hasDeadline: boolean;
}

/** Mutable accumulator state for the osu!standard Flashlight (`FL`) skill. */
export interface OsuFlashlightState {
    readonly active: boolean;
    readonly hasHidden: boolean;
    readonly isTouchDevice: boolean;
    readonly isRelax: boolean;
    readonly isAutopilot: boolean;
    readonly magnetisedFactor: number;
    readonly deflateFactor: number;
    readonly series: StrainSeries;
    currentStrain: number;
}

/**
 * Creates a fresh {@link OsuAimState} configured for the active mod flags.
 *
 * @param mods - Resolved mod flags (AP/TD/RX/MG affect aim scaling).
 * @param includeSliders - When `false`, tracks the sliderless aim series used for `sliderFactor`.
 * @returns Initialized aim accumulator state with a 400 ms variable-length strain series.
 */
export function createOsuAimState(mods: ResolvedMods, includeSliders: boolean): OsuAimState {
    return {
        includeSliders,
        isAutopilot: hasMod(mods, ModFlag.AP),
        isTouchDevice: hasMod(mods, ModFlag.TD),
        isRelax: hasMod(mods, ModFlag.RX),
        magnetisedFactor: hasMod(mods, ModFlag.MG) ? 1 - DEFAULT_MAGNETISED_STRENGTH : 1,
        series: createVariableStrainSeries(0.9, 400),
        currentStrain: 0,
        sliderStrains: new Float64Array(128),
        sliderCount: 0,
    };
}

/**
 * Advances the aim skill accumulator by one difficulty object.
 *
 * Blends snap (+ agility via L1.2 norm) and flow aim using a log-ratio sigmoid weighting,
 * applies TD/RX/MG/OD modifiers, decays the running aim strain (`0.2^(dt/1000)`), and pushes
 * the resulting strain into the variable-section peak series.
 *
 * @param state - Mutable aim state.
 * @param diff - Difficulty series.
 * @param map - Prepared beatmap.
 * @param index - Difficulty object index to process.
 * @returns Updated aim strain value (`0` when Autopilot is active).
 */
export function stepOsuAim(
    state: OsuAimState,
    diff: OsuDifficultySeries,
    map: OsuPreparedMap,
    index: number,
): number {
    const startTime = diff.startTime[index];
    const prevStart = index > 0 ? diff.startTime[index - 1] : 0;
    const prevStrain = state.currentStrain;

    let strain = 0;
    if (!state.isAutopilot) {
        const dt = diff.adjustedDeltaTime[index];
        const decay = pow(0.2, dt / 1000);

        let snap = evaluateSnapAim(diff, index, state.includeSliders) * 70.9;
        const agility = evaluateAgility(diff, index) * 2.35;
        let flow = evaluateFlowAim(diff, map, index, state.includeSliders) * 242;

        // Softly partition snap vs flow contribution based on their log ratio (logistic gate).
        let combinedSnap = pNorm(1.2, snap, agility);
        const ratio = flow / combinedSnap;
        const pSnap = ratio === 0 ? 0 : Number.isNaN(ratio) ? 1 : sigmoidExp(-7.27 * Math.log(ratio));
        const pFlow = 1 - pSnap;

        if (state.isTouchDevice) {
            snap = pow(snap, 0.89);
            combinedSnap = pNorm(1.2, snap, agility);
        }

        if (state.isRelax) {
            combinedSnap *= 0.75;
            flow *= 0.6;
        }

        let adjusted = (combinedSnap * pSnap + flow * pFlow) * 1.12;
        adjusted *= state.magnetisedFactor;
        adjusted *= 0.985 + pow(Math.max(0, diff.overallDifficulty), 2) / 4000;

        state.currentStrain = prevStrain * decay + adjusted * (1 - decay);
        strain = state.currentStrain;

        if (diff.kind[index] === OsuObjectKind.Slider)
            appendFloat64(state, strain);
    }

    pushVariableStrain(
        state.series,
        index,
        startTime,
        strain,
        (sectionBegin) => prevStrain * pow(0.2, (sectionBegin - prevStart) / 1000),
    );

    return strain;
}

/**
 * Computes the aggregated aim difficulty value from variable-length strain peaks.
 *
 * Subdivides peaks within the first `AIM_REDUCED_TIME` (4000 ms) into 20 ms chunks scaled along
 * a logarithmic ramp from `0.727` to `1.0`, sorts all chunks descending, and integrates under an
 * exponential decay weight curve (`0.9^elapsed`) normalized by `1 / (1 - decayWeight)`.
 *
 * @param state - Populated aim accumulator state.
 * @returns Aggregated raw aim difficulty value (`0` if no positive peaks exist).
 */
export function computeOsuAimDifficulty(state: OsuAimState): number {
    const rawVals: number[] = [];
    const rawLens: number[] = [];

    visitVariablePeaks(state.series, (val, len) => {
        if (val > 0) {
            rawVals.push(val);
            rawLens.push(len);
        }
    });

    const n = rawVals.length;
    if (n === 0)
        return 0;

    // 1. Subdivide opening peaks (first 4000 ms) into 20 ms chunks with a log10 ramp-up.
    let time = 0;
    let skip = 0;

    while (rawVals.length > skip && time < AIM_REDUCED_TIME) {
        const peakVal = rawVals[skip];
        const peakLen = rawLens[skip];

        for (let added = 0; added < peakLen; added += AIM_CHUNK_SIZE) {
            const scale = Math.log10(lerp(1, 10, clamp((time + added) / AIM_REDUCED_TIME, 0, 1)));
            rawVals.push(peakVal * lerp(AIM_REDUCED_BASELINE, 1, scale));
            rawLens.push(bankersRound(Math.min(AIM_CHUNK_SIZE, peakLen - added)));
        }

        time += peakLen;
        skip++;
    }

    // 2. Sort remaining chunks descending and integrate continuous exponential decay weights.
    const reducedCount = rawVals.length - skip;
    const order = new Int32Array(reducedCount);
    for (let i = 0; i < reducedCount; i++)
        order[i] = skip + i;

    order.sort((a, b) => rawVals[b] - rawVals[a]);

    const decayWeight = state.series.decayWeight;
    const maxSecLen = state.series.maxSectionLength;
    let difficulty = 0;
    let elapsed = 0;

    for (let i = 0; i < reducedCount; i++) {
        const idx = order[i];
        const start = elapsed;
        const end = elapsed + rawLens[idx] / maxSecLen;
        const weight = pow(decayWeight, start) - pow(decayWeight, end);
        difficulty += rawVals[idx] * weight;
        elapsed = end;
    }

    return difficulty / (1 - decayWeight);
}

/**
 * Counts sliders whose aim strain is significant relative to the map's highest slider aim strain.
 *
 * Used during performance calculation to scale the slider-drop nerf against `sliderFactor`.
 */
export function countAimDifficultSliders(state: OsuAimState): number {
    const n = state.sliderCount;
    if (n === 0)
        return 0;

    const vals = state.sliderStrains;
    let maxStrain = 0;
    for (let i = 0; i < n; i++) {
        if (vals[i] > maxStrain)
            maxStrain = vals[i];
    }

    if (maxStrain === 0)
        return 0;

    let sum = 0;
    for (let i = 0; i < n; i++)
        sum += sigmoid(vals[i] / maxStrain, 0.5, 12);

    return sum;
}

/**
 * Counts sliders whose aim strain sits near the consistent top aim strain level.
 *
 * Used to compute `aimTopWeightedSliderFactor` for Classic sliderbreak estimation.
 */
export function countAimTopWeightedSliders(state: OsuAimState, difficultyValue: number): number {
    const n = state.sliderCount;
    if (n === 0)
        return 0;

    const consistentTop = difficultyValue * (1 - state.series.decayWeight);
    if (consistentTop === 0)
        return 0;

    const vals = state.sliderStrains;
    let sum = 0;
    for (let i = 0; i < n; i++)
        sum += sigmoid(vals[i] / consistentTop, 0.88, 10, 1.1);

    return sum;
}

/**
 * Counts the effective number of top-weighted aim strains relative to `difficultyValue`.
 */
export function countAimTopWeightedStrains(state: OsuAimState, difficultyValue: number): number {
    return countTopVariableStrains(state.series, difficultyValue);
}

/**
 * Creates a fresh {@link OsuSpeedState} backed by a harmonic accumulator (`reducedCount = 20`, `decay = 0.9`).
 */
export function createOsuSpeedState(mods: ResolvedMods): OsuSpeedState {
    return {
        isRelax: hasMod(mods, ModFlag.RX),
        isAutopilot: hasMod(mods, ModFlag.AP),
        series: createHarmonicSeries(20, 0.9),
        currentStrain: 0,
        sliderStrains: new Float64Array(128),
        sliderCount: 0,
    };
}

/**
 * Advances the speed skill accumulator by one difficulty object.
 *
 * Updates exponentially decayed tapping speed strain (`0.3^(dt/1000)`), multiplies by the object's
 * rhythm complexity multiplier, records slider speed strains, and pushes to the harmonic series.
 *
 * @param state - Mutable speed state.
 * @param diff - Difficulty series.
 * @param index - Difficulty object index to process.
 * @returns Combined speed × rhythm strain (`0` when Relax is active).
 */
export function stepOsuSpeed(
    state: OsuSpeedState,
    diff: OsuDifficultySeries,
    index: number,
): number {
    let totalStrain = 0;

    if (!state.isRelax) {
        const decay = pow(0.3, diff.adjustedDeltaTime[index] / 1000);
        const rhythm = evaluateRhythm(diff, index);
        let speed = evaluateSpeed(diff, index);

        if (state.isAutopilot)
            speed *= 0.5;

        state.currentStrain = state.currentStrain * decay + speed * (1 - decay) * 1.16;
        totalStrain = state.currentStrain * rhythm;

        if (diff.kind[index] === OsuObjectKind.Slider)
            appendFloat64(state, totalStrain);
    }

    pushHarmonicValue(state.series, totalStrain);
    return totalStrain;
}

/**
 * Evaluates the harmonic speed series to obtain aggregated difficulty and total harmonic weight.
 */
export function evaluateOsuSpeed(state: OsuSpeedState): HarmonicResult {
    return evaluateHarmonic(state.series);
}

/**
 * Counts objects whose speed strain is significant relative to the map's peak speed strain (`speedNoteCount`).
 */
export function countSpeedRelevantObjects(state: OsuSpeedState): number {
    const n = state.series.count;
    if (n === 0)
        return 0;

    const vals = state.series.values;
    let maxStrain = 0;
    for (let i = 0; i < n; i++) {
        if (vals[i] > maxStrain)
            maxStrain = vals[i];
    }

    if (maxStrain === 0)
        return 0;

    let sum = 0;
    for (let i = 0; i < n; i++)
        sum += sigmoid(vals[i] / maxStrain, 0.5, 12);

    return sum;
}

/**
 * Counts sliders whose speed strain sits near the consistent top speed strain (`difficultyValue / weightSum`).
 */
export function countSpeedTopWeightedSliders(
    state: OsuSpeedState,
    difficultyValue: number,
    weightSum: number,
): number {
    const n = state.sliderCount;
    if (n === 0 || weightSum === 0)
        return 0;

    const consistentTop = difficultyValue / weightSum;
    if (consistentTop === 0)
        return 0;

    const vals = state.sliderStrains;
    let sum = 0;
    for (let i = 0; i < n; i++)
        sum += sigmoid(vals[i] / consistentTop, 0.88, 10, 1.1);

    return sum;
}

/**
 * Creates a fresh {@link OsuReadingState} backed by a harmonic accumulator (`reducedCount = 1`, `decay = 0.9`).
 */
export function createOsuReadingState(mods: ResolvedMods): OsuReadingState {
    return {
        hasHidden: hasMod(mods, ModFlag.HD),
        isTouchDevice: hasMod(mods, ModFlag.TD),
        isRelax: hasMod(mods, ModFlag.RX),
        isAutopilot: hasMod(mods, ModFlag.AP),
        magnetisedFactor: hasMod(mods, ModFlag.MG) ? 1 - DEFAULT_MAGNETISED_STRENGTH : 1,
        series: createHarmonicSeries(1, 0.9),
        currentStrain: 0,
        reducedNoteCount: 0,
        reducedDeadline: 0,
        hasDeadline: false,
    };
}

/**
 * Advances the reading skill accumulator by one difficulty object.
 *
 * Applies TD/MG/RX/AP/OD modifiers, updates running reading strain with `0.8^(dt/1000)` decay,
 * and tracks how many notes fall inside the opening 60-second ramp-up window.
 *
 * @param state - Mutable reading state.
 * @param diff - Difficulty series.
 * @param map - Prepared beatmap.
 * @param index - Difficulty object index to process.
 * @returns Updated reading strain value.
 */
export function stepOsuReading(
    state: OsuReadingState,
    diff: OsuDifficultySeries,
    map: OsuPreparedMap,
    index: number,
): number {
    const decay = pow(0.8, diff.deltaTime[index] / 1000);
    let reading = evaluateReading(diff, map, index, state.hasHidden);

    if (state.isTouchDevice)
        reading = pow(reading, 0.89);

    reading *= state.magnetisedFactor;

    if (state.isRelax)
        reading *= 0.4;

    if (state.isAutopilot)
        reading *= 0.1;

    reading *= 0.825 + pow(Math.max(0, diff.overallDifficulty), 2.2) / 1125;

    state.currentStrain = state.currentStrain * decay + reading * (1 - decay) * 2.5;

    // Count notes within the first 60 s so evaluateOsuReading can apply its log10 opening ramp-up.
    const st = diff.startTime[index];
    if (!state.hasDeadline) {
        state.reducedDeadline = st + READING_RAMP_DURATION;
        state.hasDeadline = true;
    }

    if (st <= state.reducedDeadline)
        state.reducedNoteCount++;

    pushHarmonicValue(state.series, state.currentStrain);
    return state.currentStrain;
}

/**
 * Evaluates the harmonic reading series after filtering positive strains and applying a
 * logarithmic ramp-up over the opening 60 seconds (`reducedNoteCount`).
 */
export function evaluateOsuReading(state: OsuReadingState): HarmonicResult {
    const reducedCount = state.reducedNoteCount;
    return evaluateHarmonic(state.series, (raw, count) => {
        const filtered = new Float64Array(count);
        let posCount = 0;

        for (let i = 0; i < count; i++) {
            const v = raw[i];
            if (v > 0)
                filtered[posCount++] = v;
        }

        const rampLimit = Math.min(posCount, reducedCount);
        for (let i = 0; i < rampLimit; i++) {
            const scale = Math.log10(lerp(1, 10, clamp(i / reducedCount, 0, 1)));
            filtered[i] *= scale;
        }

        return filtered;
    });
}

/**
 * Counts reading notes whose strain is near or above the consistent top reading strain (`difficultyValue / weightSum`).
 */
export function countReadingDifficultNotes(
    state: OsuReadingState,
    difficultyValue: number,
    weightSum: number,
): number {
    const n = state.series.count;
    if (n === 0 || weightSum === 0)
        return 0;

    const consistentTop = difficultyValue / weightSum;
    if (consistentTop === 0)
        return 0;

    const invTop = 1 / consistentTop;
    const vals = state.series.values;
    let sum = 0;
    for (let i = 0; i < n; i++)
        sum += sigmoid(vals[i] * invTop, 1.15, 5, 1.1);

    return sum;
}

/**
 * Creates a fresh {@link OsuFlashlightState} backed by a 400 ms fixed-section strain peak series.
 */
export function createOsuFlashlightState(mods: ResolvedMods): OsuFlashlightState {
    return {
        active: hasMod(mods, ModFlag.FL),
        hasHidden: hasMod(mods, ModFlag.HD),
        isTouchDevice: hasMod(mods, ModFlag.TD),
        isRelax: hasMod(mods, ModFlag.RX),
        isAutopilot: hasMod(mods, ModFlag.AP),
        magnetisedFactor: hasMod(mods, ModFlag.MG) ? 1 - DEFAULT_MAGNETISED_STRENGTH : 1,
        deflateFactor: hasMod(mods, ModFlag.DF) ? clamp(unlerp(DEFAULT_DEFLATE_START_SCALE, 11, 1), 0.1, 1) : 1,
        series: createStrainSeries(400, 0.9, false),
        currentStrain: 0,
    };
}

/**
 * Advances the Flashlight (`FL`) skill accumulator by one difficulty object.
 *
 * Applies TD/MG/DF/RX/AP/OD modifiers, decays the running Flashlight strain (`0.15^(dt/1000)`),
 * and pushes the sample into the 400 ms fixed-section peak series.
 *
 * @param state - Mutable Flashlight state.
 * @param diff - Difficulty series.
 * @param map - Prepared beatmap.
 * @param index - Difficulty object index to process.
 * @returns Updated Flashlight strain value (`0` if `FL` is not active).
 */
export function stepOsuFlashlight(
    state: OsuFlashlightState,
    diff: OsuDifficultySeries,
    map: OsuPreparedMap,
    index: number,
): number {
    if (!state.active)
        return 0;

    const prevStrain = state.currentStrain;
    const prevStart = index > 0 ? diff.startTime[index - 1] : 0;

    let fl = evaluateFlashlight(diff, map, index, state.hasHidden);

    if (state.isTouchDevice)
        fl = pow(fl, 0.9);

    fl *= state.magnetisedFactor * state.deflateFactor;

    if (state.isRelax)
        fl *= 0.7;

    if (state.isAutopilot)
        fl *= 0.4;

    fl *= 0.985 + pow(Math.max(0, diff.overallDifficulty), 2) / 4000;

    const nextStrain = prevStrain * pow(0.15, diff.deltaTime[index] / 1000) + fl * 0.058;
    state.currentStrain = nextStrain;

    pushStrainSample(
        state.series,
        index,
        diff.startTime[index],
        nextStrain,
        (sectionEnd) => prevStrain * pow(0.15, (sectionEnd - prevStart) / 1000),
    );

    return nextStrain;
}

/**
 * Aggregates Flashlight difficulty by summing all 400 ms section peaks (unweighted) and applying
 * a map-length multiplier that ramps from `0.7` to `1.0` over the first 400 objects.
 *
 * @param state - Populated Flashlight state.
 * @param totalObjects - Total number of hit objects processed so far.
 * @returns Raw Flashlight difficulty value.
 */
export function computeOsuFlashlightDifficulty(state: OsuFlashlightState, totalObjects: number): number {
    const peaks = snapshotStrainPeaks(state.series);
    let sum = 0;
    for (let i = 0; i < peaks.length; i++)
        sum += peaks[i];

    const lengthMult =
        0.7 +
        0.1 * Math.min(1, totalObjects / 200) +
        (totalObjects > 200 ? 0.2 * Math.min(1, (totalObjects - 200) / 200) : 0);

    return sum * lengthMult;
}

/**
 * Converts a Flashlight difficulty rating into base Flashlight performance value (`25 * rating^2`).
 */
export function flashlightToPerformance(rating: number): number {
    return 25 * pow(rating, 2);
}

/**
 * Appends a slider strain value to a dynamically resized `Float64Array`, doubling capacity on overflow.
 */
function appendFloat64(state: { sliderStrains: Float64Array; sliderCount: number }, value: number): void {
    if (state.sliderCount === state.sliderStrains.length) {
        const grown = new Float64Array(state.sliderStrains.length << 1);
        grown.set(state.sliderStrains);
        state.sliderStrains = grown;
    }

    state.sliderStrains[state.sliderCount++] = value;
}