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

import {toInt32} from "../../core/math.ts";
import {hasMod, ModFlag, type ModInput, type ResolvedMods, resolveMods} from "../../core/mods";
import type {BeatmapData} from "../../core/types";
import {buildOsuDifficultyAttributes} from "./difficulty";
import {buildOsuDifficultySeries} from "./difficulty-objects";
import {computeLegacyPeppyStars} from "./legacy-score";
import {calculateOsuPerformance} from "./performance";
import {prepareOsuBeatmap} from "./prepare";
import {
    createOsuAimState,
    createOsuFlashlightState,
    createOsuReadingState,
    createOsuSpeedState,
    stepOsuAim,
    stepOsuFlashlight,
    stepOsuReading,
    stepOsuSpeed,
} from "./skills";
import {
    type OsuDifficultyAttributes,
    OsuObjectKind,
    type OsuPerformanceAttributes,
    type OsuScoreInput,
} from "./types";

/** Maximum legal osu!stable spinner speed (477 RPM expressed in rotations per second). */
const MAX_ROTATIONS_PER_SEC = 477 / 60;
/** Minimum spinner rotation rate (rotations per second) required for completion in legacy scoring. */
const MIN_ROTATIONS_PER_SEC = 3;

/**
 * Incremental osu!standard difficulty calculator that steps through a beatmap one hit object
 * at a time, yielding prefix {@link OsuDifficultyAttributes} after each object.
 *
 * Implements `Iterable<OsuDifficultyAttributes>` for convenient `for...of` iteration over the map.
 */
export interface OsuGradualDifficulty extends Iterable<OsuDifficultyAttributes> {
    /** Total number of hit objects in the beatmap. */
    readonly totalObjects: number;
    /** Number of hit objects processed so far (`0..totalObjects`). */
    readonly processed: number;

    /**
     * Advances by one hit object and returns the updated prefix difficulty attributes.
     *
     * @returns Difficulty attributes for the first `processed` objects, or `undefined` once exhausted.
     */
    next(): OsuDifficultyAttributes | undefined;

    /**
     * Skips `skip` hit objects without snapshotting intermediate attributes, then advances one more
     * object and returns its difficulty attributes.
     *
     * @param skip - Non-negative number of objects to skip before taking a snapshot (`0` behaves like `next()`).
     * @returns Difficulty attributes after `skip + 1` objects, or `undefined` if fewer objects remain.
     */
    nth(skip: number): OsuDifficultyAttributes | undefined;
}

/**
 * Incremental osu!standard performance calculator that steps through a beatmap alongside live
 * or partial score state, yielding prefix {@link OsuPerformanceAttributes}.
 */
export interface OsuGradualPerformance {
    /** Total number of hit objects in the beatmap. */
    readonly totalObjects: number;
    /** Number of hit objects processed so far (`0..totalObjects`). */
    readonly processed: number;

    /**
     * Advances by one hit object and evaluates performance for the given partial `score`.
     *
     * @param score - Optional score statistics up to the current object; defaults to a prefix FC SS.
     * @returns Prefix performance attributes, or `undefined` once all objects are processed.
     */
    next(score?: OsuScoreInput): OsuPerformanceAttributes | undefined;

    /**
     * Skips `skip` hit objects without computing intermediate PP, advances one more object, and
     * evaluates performance for `score`.
     *
     * @param skip - Non-negative number of objects to skip before evaluating PP.
     * @param score - Optional score statistics at the target object.
     * @returns Performance attributes after `skip + 1` objects, or `undefined` if fewer objects remain.
     */
    nth(skip: number, score?: OsuScoreInput): OsuPerformanceAttributes | undefined;
}

/**
 * Creates a gradual osu!standard difficulty calculator for incremental prefix evaluation.
 *
 * Precomputes the prepared map and difficulty series once, then steps all skill accumulators
 * (aim, aimNoSliders, speed, reading, optional flashlight) and legacy ScoreV1 counters object by object.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Optional mod specification (acronyms, bitmask, mod objects, or pre-resolved mods).
 * @returns An {@link OsuGradualDifficulty} stepper/iterable.
 * @example
 * ```ts
 * const gradual = createOsuGradualDifficulty(beatmap, ["DT"]);
 * for (const attrs of gradual) {
 *     // attrs reflects difficulty up to gradual.processed objects
 * }
 * ```
 */
export function createOsuGradualDifficulty(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods,
): OsuGradualDifficulty {
    const resolved =
        typeof mods === "object" && mods !== null && !Array.isArray(mods) && "bits" in mods
            ? mods
            : resolveMods(mods, "osu");

    const bundle = prepareOsuBeatmap(beatmap, resolved);
    const map = bundle.map;
    const total = map.count;
    const hasFL = hasMod(resolved, ModFlag.FL);
    const peppyStars = computeLegacyPeppyStars(beatmap);
    const stepMult = 12 * peppyStars;

    const series = buildOsuDifficultySeries(map, resolved.clockRate);
    const aim = createOsuAimState(resolved, true);
    const aimNoSliders = createOsuAimState(resolved, false);
    const speed = createOsuSpeedState(resolved);
    const reading = createOsuReadingState(resolved);
    const flashlight = hasFL ? createOsuFlashlightState(resolved) : undefined;

    let cursor = 0;
    let circles = 0;
    let sliders = 0;
    let spinners = 0;
    let combo = 0;
    let largeTicks = 0;
    let nestedScoreSum = 0;
    let comboScore = 0;

    /**
     * Advances internal object/combo/legacy-score counters by one map object and steps all skill
     * accumulators for the corresponding difficulty transition (`idx - 1` when `idx > 0`).
     */
    function advanceOne(): boolean {
        if (cursor >= total)
            return false;

        const idx = cursor;
        const k = map.kind[idx];

        // Update prefix object counts, max combo, and running ScoreV1 nested/combo totals.
        if (k === OsuObjectKind.Slider) {
            sliders++;
            const ticks = map.sliderTickCount[idx];
            const reps = map.repeats[idx];
            const comboGain = map.sliderComboCount[idx];
            largeTicks += ticks + reps;
            nestedScoreSum += (2 + reps) * 30 + ticks * 10;
            combo += comboGain;
            if (combo > 1)
                comboScore += ((combo - 1) * stepMult) | 0;
        } else if (k === OsuObjectKind.Spinner) {
            spinners++;
            nestedScoreSum += spinnerLegacyScore(map.endTime[idx] - map.startTime[idx]);
            if (combo > 1)
                comboScore += ((combo - 1) * stepMult) | 0;
            combo++;
        } else {
            circles++;
            if (combo > 1)
                comboScore += ((combo - 1) * stepMult) | 0;
            combo++;
        }

        // Difficulty series entry `idx - 1` represents the transition from object `idx - 1` to `idx`;
        // object 0 has no preceding transition so skills only step starting at `idx = 1`.
        if (idx > 0) {
            const diffIdx = idx - 1;
            stepOsuAim(aim, series, map, diffIdx);
            stepOsuAim(aimNoSliders, series, map, diffIdx);
            stepOsuSpeed(speed, series, diffIdx);
            stepOsuReading(reading, series, map, diffIdx);
            if (flashlight !== undefined)
                stepOsuFlashlight(flashlight, series, map, diffIdx);
        }

        cursor++;
        return true;
    }

    /** Materializes {@link OsuDifficultyAttributes} from the current prefix accumulator state. */
    function snapshot(): OsuDifficultyAttributes {
        return buildOsuDifficultyAttributes(
            bundle,
            resolved,
            aim,
            aimNoSliders,
            speed,
            reading,
            flashlight,
            cursor,
            combo,
            circles,
            sliders,
            spinners,
            largeTicks,
            cursor > 0 ? nestedScoreSum / cursor : 0,
            peppyStars,
            comboScore,
        );
    }

    /** Steps forward by one hit object and returns its difficulty snapshot. */
    function next(): OsuDifficultyAttributes | undefined {
        if (!advanceOne())
            return undefined;

        return snapshot();
    }

    /** Skips `skip` hit objects (clamped to int32 >= 0) and snapshots the following object. */
    function nth(skip: number): OsuDifficultyAttributes | undefined {
        const remaining = total - cursor;
        const steps = Number.isNaN(skip) ? 0 : Math.min(remaining, Math.max(0, toInt32(skip)));
        for (let i = 0; i < steps; i++) {
            if (!advanceOne())
                return undefined;
        }

        return next();
    }

    return {
        totalObjects: total,
        /** Number of hit objects processed so far. */
        get processed() {
            return cursor;
        },
        next,
        nth,
        /** Returns an iterator yielding prefix {@link OsuDifficultyAttributes} for each remaining object. */
        [Symbol.iterator](): Iterator<OsuDifficultyAttributes> {
            return {
                /** Advances the gradual calculator by one object for `for...of` iteration. */
                next(): IteratorResult<OsuDifficultyAttributes> {
                    const value = next();
                    return value === undefined ? {value: undefined, done: true} : {value, done: false};
                },
            };
        },
    };
}

/**
 * Creates a gradual osu!standard performance calculator wrapping {@link createOsuGradualDifficulty}.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Optional mod specification (acronyms, bitmask, mod objects, or pre-resolved mods).
 * @returns An {@link OsuGradualPerformance} stepper for live/incremental PP calculation.
 * @example
 * ```ts
 * const gradualPP = createOsuGradualPerformance(beatmap, ["HD"]);
 * const perfAt100 = gradualPP.nth(99, { maxCombo: 120, n300: 98, n100: 2 });
 * ```
 */
export function createOsuGradualPerformance(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods,
): OsuGradualPerformance {
    const gradualDiff = createOsuGradualDifficulty(beatmap, mods);

    return {
        totalObjects: gradualDiff.totalObjects,
        /** Number of hit objects processed so far. */
        get processed() {
            return gradualDiff.processed;
        },
        /** Advances one hit object and computes performance for `score`. */
        next(score?: OsuScoreInput): OsuPerformanceAttributes | undefined {
            const attrs = gradualDiff.next();
            return attrs === undefined ? undefined : calculateOsuPerformance(attrs, score);
        },
        /** Skips `skip` hit objects, advances one more, and computes performance for `score`. */
        nth(skip: number, score?: OsuScoreInput): OsuPerformanceAttributes | undefined {
            const attrs = gradualDiff.nth(skip);
            return attrs === undefined ? undefined : calculateOsuPerformance(attrs, score);
        },
    };
}

/**
 * Computes maximum legacy ScoreV1 spin + bonus points for a spinner of duration `durationMs` ms
 * (matching `computeSpinnerScore` in `legacy-score.ts`).
 */
function spinnerLegacyScore(durationMs: number): number {
    const seconds = durationMs / 1000;
    const totalHalfSpins = (seconds * MAX_ROTATIONS_PER_SEC * 2) | 0;
    const halfSpinsForCompletion = (seconds * MIN_ROTATIONS_PER_SEC) | 0;
    const halfSpinsBeforeBonus = halfSpinsForCompletion + 3;
    const fullSpins = (totalHalfSpins / 2) | 0;

    let bonusSpins = ((totalHalfSpins - halfSpinsBeforeBonus) / 2) | 0;
    bonusSpins = Math.max(0, bonusSpins - ((fullSpins / 2) | 0));

    return fullSpins * 100 + bonusSpins * 1000;
}