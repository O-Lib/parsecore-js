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
import {type ModInput, type ResolvedMods, resolveMods} from "../../core/mods";
import type {BeatmapData} from "../../core/types";
import {buildManiaDifficultyAttributes} from "./difficulty";
import {calculateManiaPerformance} from "./performance";
import {prepareManiaBeatmap} from "./prepare";
import {
    buildManiaStrainSeries,
    createManiaStrainState,
    stepManiaStrain
} from "./strain";
import type {
    ManiaDifficultyAttributes,
    ManiaPerformanceAttributes,
    ManiaScoreInput
} from "./types";

/**
 * Stateful incremental difficulty calculator for osu!mania beatmaps.
 *
 * Advances one hit object at a time in sorted start-time order so callers can inspect
 * intermediate star rating, combo, and note/hold counts without recomputing from scratch.
 */
export interface ManiaGradualDifficulty extends Iterable<ManiaDifficultyAttributes> {
    /** Total number of prepared mania hit objects in the beatmap. */
    readonly totalObjects: number;
    /** Number of objects processed so far (`0` through `totalObjects`). */
    readonly processed: number;

    /**
     * Processes the next hit object and returns the updated difficulty attributes.
     *
     * @returns Difficulty snapshot after advancing one object, or `undefined` once exhausted.
     */
    next(): ManiaDifficultyAttributes | undefined;

    /**
     * Skips `skip` objects without constructing intermediate snapshots, then processes and returns the next one.
     *
     * @param skip - Number of objects to skip (clamped to `>= 0`).
     * @returns Difficulty snapshot after advancing `skip + 1` objects, or `undefined` if the end is reached.
     */
    nth(skip: number): ManiaDifficultyAttributes | undefined;
}

/**
 * Stateful incremental performance (PP) calculator for osu!mania beatmaps.
 *
 * Wraps {@link ManiaGradualDifficulty} to evaluate live or progressive PP at each hit object.
 */
export interface ManiaGradualPerformance {
    /** Total number of prepared mania hit objects in the beatmap. */
    readonly totalObjects: number;
    /** Number of objects processed so far (`0` through `totalObjects`). */
    readonly processed: number;

    /**
     * Advances by one hit object and computes performance attributes for the given score state.
     *
     * @param score - Optional judgement counts at the current point in the play.
     * @returns Performance snapshot after advancing one object, or `undefined` once exhausted.
     */
    next(score?: ManiaScoreInput): ManiaPerformanceAttributes | undefined;

    /**
     * Skips `skip` objects, advances one more, and computes performance attributes for the given score state.
     *
     * @param skip - Number of objects to skip (clamped to `>= 0`).
     * @param score - Optional judgement counts at the target point in the play.
     * @returns Performance snapshot after advancing `skip + 1` objects, or `undefined` if the end is reached.
     */
    nth(skip: number, score?: ManiaScoreInput): ManiaPerformanceAttributes | undefined;
}

/**
 * Creates a gradual osu!mania difficulty calculator that yields attributes object by object.
 *
 * @param beatmap - Parsed beatmap data (native mania or osu!standard for conversion).
 * @param mods - Optional mod specification or pre-resolved mod state.
 * @returns An iterable {@link ManiaGradualDifficulty} stepper.
 * @example
 * ```ts
 * const gradual = createManiaGradualDifficulty(beatmap, ["DT"]);
 * for (const attrs of gradual) {
 *     // attrs reflects difficulty up to gradual.processed objects
 * }
 * ```
 */
export function createManiaGradualDifficulty(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): ManiaGradualDifficulty {
    const resolved =
        typeof mods === "object" && mods !== null && !Array.isArray(mods) && "bits" in mods
            ? mods
            : resolveMods(mods, "mania");

    const map = prepareManiaBeatmap(beatmap, resolved);
    const total = map.count;
    const series = buildManiaStrainSeries(map, resolved.clockRate);
    const strain = createManiaStrainState(map.totalColumns);

    let cursor = 0;
    let combo = 0;
    let notes = 0;
    let holds = 0;

    /**
     * Advances internal object counters and strain state by a single sorted hit object.
     *
     * @returns `true` if an object was consumed, or `false` when already at the end of the map.
     */
    function advanceOne(): boolean {
        if (cursor >= total)
            return false;

        // Follow the same banker-rounded start-time order used to construct the strain series.
        const objIdx = series.sortedOrder[cursor];
        if (map.isHold[objIdx] !== 0) {
            holds++;
            combo += 1 + (((map.endTime[objIdx] - map.startTime[objIdx]) / 100) | 0);
        } else {
            notes++;
            combo++;
        }

        // Strain entries are defined between consecutive objects, so index 0 has no strain step.
        if (cursor >= 1)
            stepManiaStrain(strain, series, cursor - 1);

        cursor++;
        return true;
    }

    /** Builds a {@link ManiaDifficultyAttributes} snapshot from the current cursor state. */
    function snapshot(): ManiaDifficultyAttributes {
        return buildManiaDifficultyAttributes(
            resolved,
            map.totalColumns,
            map.isConvert,
            strain,
            combo,
            notes,
            holds
        );
    }

    /** Advances by one hit object and returns the resulting difficulty snapshot. */
    function next(): ManiaDifficultyAttributes | undefined {
        if (!advanceOne())
            return undefined;

        return snapshot();
    }

    /** Skips `skip` hit objects and returns the difficulty snapshot for the following object. */
    function nth(skip: number): ManiaDifficultyAttributes | undefined {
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
        /** Returns an iterator that yields difficulty attributes for each remaining hit object. */
        [Symbol.iterator](): Iterator<ManiaDifficultyAttributes> {
            return {
                /** Advances the iterator by one hit object. */
                next(): IteratorResult<ManiaDifficultyAttributes> {
                    const value = next();
                    return value === undefined ? {value: undefined, done: true} : {value, done: false};
                }
            };
        }
    };
}

/**
 * Creates a gradual osu!mania performance calculator for evaluating PP progressively across a beatmap.
 *
 * @param beatmap - Parsed beatmap data (native mania or osu!standard for conversion).
 * @param mods - Optional mod specification or pre-resolved mod state.
 * @returns A {@link ManiaGradualPerformance} stepper.
 * @example
 * ```ts
 * const gradual = createManiaGradualPerformance(beatmap);
 * const mid = gradual.nth(99, { n300: 10, misses: 1 });
 * ```
 */
export function createManiaGradualPerformance(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): ManiaGradualPerformance {
    const gradualDiff = createManiaGradualDifficulty(beatmap, mods);

    return {
        totalObjects: gradualDiff.totalObjects,
        /** Number of hit objects processed so far. */
        get processed() {
            return gradualDiff.processed;
        },
        /** Advances by one hit object and returns the updated performance attributes. */
        next(score?: ManiaScoreInput): ManiaPerformanceAttributes | undefined {
            const attrs = gradualDiff.next();
            return attrs === undefined ? undefined : calculateManiaPerformance(attrs, score);
        },
        /** Skips `skip` hit objects, advances one more, and returns the updated performance attributes. */
        nth(skip: number, score?: ManiaScoreInput): ManiaPerformanceAttributes | undefined {
            const attrs = gradualDiff.nth(skip);
            return attrs === undefined ? undefined : calculateManiaPerformance(attrs, score);
        }
    };
}