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
    createStrainSeries,
    pushStrainSample,
    type StrainSeries
} from "../../core/accumulators/strain-series";
import {pow, sigmoid, sigmoidExp, unlerp} from "../../core/math";
import {
    evaluateTaikoColour,
    evaluateTaikoReading,
    evaluateTaikoRhythm
} from "./evaluators";
import type {TaikoDifficultySeries} from "./preprocess";
import {TaikoObjectKind} from "./types";

/** Mutable strain-decay state shared by osu!taiko Rhythm and Colour skills. */
export interface TaikoDecaySkillState {
    readonly series: StrainSeries;
    currentStrain: number;
}

/** Mutable strain-decay state for the osu!taiko Reading skill, including its inner streak accumulator. */
export interface TaikoReadingSkillState {
    readonly series: StrainSeries;
    currentStrain: number;
    innerStrain: number;
}

/** Mutable strain-decay state for full or single-colour osu!taiko Stamina skills. */
export interface TaikoStaminaSkillState {
    readonly singleColour: boolean;
    readonly isOsuConvert: boolean;
    readonly series: StrainSeries;
    currentStrain: number;
}

/** Creates initial state for the osu!taiko Rhythm skill (`400` ms sections, `0.9` decay weight). */
export function createTaikoRhythmState(): TaikoDecaySkillState {
    return {
        series: createStrainSeries(400, 0.9, true),
        currentStrain: 0
    };
}

/**
 * Advances the osu!taiko Rhythm skill by one difficulty object.
 *
 * Rhythm evaluation is gated by `rawStamina` so low-speed rhythm shifts do not inflate strain,
 * then accumulated with a `0.4^(dt / 1000)` exponential decay.
 *
 * @param state - Mutable rhythm skill state.
 * @param diff - Preprocessed difficulty series.
 * @param index - Current difficulty-series index.
 * @param rawStamina - Unscaled stamina evaluation at `index`.
 * @returns Updated rhythm strain value.
 */
export function stepTaikoRhythm(
    state: TaikoDecaySkillState,
    diff: TaikoDifficultySeries,
    index: number,
    rawStamina: number
): number {
    const prevStrain = state.currentStrain;
    const prevStart = index > 0 ? diff.startTime[index - 1] : 0;

    const rhythm = evaluateTaikoRhythm(diff, index);
    // Gate rhythm difficulty by stamina so very slow patterns contribute negligible rhythm strain.
    const gated = rhythm * sigmoid(rawStamina - 0.5, 1 / 15, 50);

    const nextStrain = prevStrain * pow(0.4, diff.deltaTime[index] / 1000) + gated;
    state.currentStrain = nextStrain;

    pushStrainSample(
        state.series,
        index,
        diff.startTime[index],
        nextStrain,
        (sectionEnd) => prevStrain * pow(0.4, (sectionEnd - prevStart) / 1000)
    );

    return nextStrain;
}

/** Creates initial state for the osu!taiko Reading skill (`400` ms sections, `0.9` decay weight). */
export function createTaikoReadingState(): TaikoReadingSkillState {
    return {
        series: createStrainSeries(400, 0.9, true),
        currentStrain: 0,
        innerStrain: 0
    };
}

/**
 * Advances the osu!taiko Reading skill by one difficulty object.
 *
 * On Hit objects, `innerStrain` is attenuated along single-colour streaks, decayed by `0.4`, and
 * incremented by {@link evaluateTaikoReading} before feeding into the `0.4^(dt / 1000)` outer strain.
 */
export function stepTaikoReading(
    state: TaikoReadingSkillState,
    diff: TaikoDifficultySeries,
    index: number
): number {
    const prevStrain = state.currentStrain;
    const prevStart = index > 0 ? diff.startTime[index - 1] : 0;

    let value = 0;
    if (diff.kind[index] === TaikoObjectKind.Hit) {
        const monoIdx = diff.monoStreakIndex[index];
        // Sustained single-colour runs reduce reading load via a decreasing mono-streak sigmoid.
        state.innerStrain *= sigmoid(monoIdx, 4, -1 / 25, 0.5) + 0.5;
        state.innerStrain *= 0.4;
        state.innerStrain += evaluateTaikoReading(diff, index);
        value = state.innerStrain;
    }

    const nextStrain = prevStrain * pow(0.4, diff.deltaTime[index] / 1000) + value;
    state.currentStrain = nextStrain;

    pushStrainSample(
        state.series,
        index,
        diff.startTime[index],
        nextStrain,
        (sectionEnd) => prevStrain * pow(0.4, (sectionEnd - prevStart) / 1000)
    );

    return nextStrain;
}

/** Creates initial state for the osu!taiko Colour skill (`400` ms sections, `0.9` decay weight). */
export function createTaikoColourState(): TaikoDecaySkillState {
    return {
        series: createStrainSeries(400, 0.9, true),
        currentStrain: 0
    };
}

/**
 * Advances the osu!taiko Colour skill by one difficulty object, scaling {@link evaluateTaikoColour}
 * by `0.12` and applying a slower `0.8^(dt / 1000)` decay to preserve pattern memory across phrases.
 */
export function stepTaikoColour(
    state: TaikoDecaySkillState,
    diff: TaikoDifficultySeries,
    index: number
): number {
    const prevStrain = state.currentStrain;
    const prevStart = index > 0 ? diff.startTime[index - 1] : 0;

    const colour = evaluateTaikoColour(diff, index) * 0.12;
    const nextStrain = prevStrain * pow(0.8, diff.deltaTime[index] / 1000) + colour;
    state.currentStrain = nextStrain;

    pushStrainSample(
        state.series,
        index,
        diff.startTime[index],
        nextStrain,
        (sectionEnd) => prevStrain * pow(0.8, (sectionEnd - prevStart) / 1000)
    );

    return nextStrain;
}

/**
 * Creates initial state for an osu!taiko Stamina skill.
 *
 * @param singleColour - When `true`, tracks mono-colour stamina only (no per-object strain capture).
 * @param isOsuConvert - Whether the source beatmap is an osu!standard convert (disables mono bonus).
 */
export function createTaikoStaminaState(
    singleColour: boolean,
    isOsuConvert: boolean
): TaikoStaminaSkillState {
    return {
        singleColour,
        isOsuConvert,
        // Per-object strains are only needed by the primary (non-singleColour) stamina skill.
        series: createStrainSeries(400, 0.9, !singleColour),
        currentStrain: 0
    };
}

/**
 * Advances either the full or single-colour osu!taiko Stamina skill by one difficulty object.
 *
 * Full stamina adds a mono-streak endurance multiplier (disabled on osu!standard converts), while
 * single-colour stamina gates its emitted peak strain so only long mono streaks (around index 10+)
 * contribute.
 */
export function stepTaikoStamina(
    state: TaikoStaminaSkillState,
    diff: TaikoDifficultySeries,
    index: number,
    rawStamina: number
): number {
    const prevStrain = state.currentStrain;
    const prevStart = index > 0 ? diff.startTime[index - 1] : 0;

    let staminaDiff = rawStamina * 1.1;
    const monoIdx = diff.monoStreakIndex[index];

    if (!state.singleColour) {
        const monoBonus = state.isOsuConvert ? 1 : 1 + 0.5 * unlerp(monoIdx, 5, 20);
        staminaDiff *= monoBonus;
    }

    state.currentStrain = prevStrain * pow(0.4, diff.deltaTime[index] / 1000) + staminaDiff;

    // Single-colour stamina gates output around mono streak index 10 and resets across empty sections.
    const outStrain = state.singleColour
        ? sigmoidExp(-(monoIdx - 10) / 2, state.currentStrain)
        : state.currentStrain;

    pushStrainSample(
        state.series,
        index,
        diff.startTime[index],
        outStrain,
        (sectionEnd) =>
            state.singleColour ? 0 : prevStrain * pow(0.4, (sectionEnd - prevStart) / 1000)
    );

    return outStrain;
}