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
import {buildTaikoDifficultyAttributes} from "./difficulty";
import {evaluateTaikoStamina} from "./evaluators";
import {calculateTaikoPerformance} from "./performance";
import {prepareTaikoBeatmap} from "./prepare";
import {buildTaikoDifficultySeries} from "./preprocess";
import {
    createTaikoColourState,
    createTaikoReadingState,
    createTaikoRhythmState,
    createTaikoStaminaState,
    stepTaikoColour,
    stepTaikoReading,
    stepTaikoRhythm,
    stepTaikoStamina
} from "./skills";
import {
    type TaikoDifficultyAttributes,
    TaikoObjectKind,
    type TaikoPerformanceAttributes,
    type TaikoScoreInput
} from "./types";

/**
 * Incremental osu!taiko difficulty calculator that advances through a beatmap one object at a time
 * and yields intermediate {@link TaikoDifficultyAttributes} snapshots.
 */
export interface TaikoGradualDifficulty extends Iterable<TaikoDifficultyAttributes> {
    /** Total number of converted osu!taiko objects in the beatmap. */
    readonly totalObjects: number;
    /** Number of objects processed so far (`0..totalObjects`). */
    readonly processed: number;

    /**
     * Advances by one object and returns the updated difficulty attributes,
     * or `undefined` once all objects have been processed.
     */
    next(): TaikoDifficultyAttributes | undefined;

    /**
     * Skips `skip` objects without constructing intermediate snapshots, then advances one more
     * object and returns its difficulty attributes (or `undefined` if exhausted).
     *
     * @param skip - Number of objects to skip before producing a snapshot (clamped to `>= 0`).
     * @returns Difficulty attributes after skipping `skip + 1` objects, or `undefined` if done.
     */
    nth(skip: number): TaikoDifficultyAttributes | undefined;
}

/**
 * Incremental osu!taiko performance calculator that advances through a beatmap one object at a
 * time and evaluates {@link TaikoPerformanceAttributes} against live or partial score states.
 */
export interface TaikoGradualPerformance {
    /** Total number of converted osu!taiko objects in the beatmap. */
    readonly totalObjects: number;
    /** Number of objects processed so far (`0..totalObjects`). */
    readonly processed: number;

    /**
     * Advances by one object and computes performance attributes for `score`,
     * or returns `undefined` once all objects have been processed.
     *
     * @param score - Optional partial score judgements up to the current object.
     * @returns Updated performance attributes, or `undefined` if exhausted.
     */
    next(score?: TaikoScoreInput): TaikoPerformanceAttributes | undefined;

    /**
     * Skips `skip` objects without computing intermediate PP, then advances one more object and
     * computes performance attributes for `score` (or `undefined` if exhausted).
     *
     * @param skip - Number of objects to skip before evaluating PP (clamped to `>= 0`).
     * @param score - Optional partial score judgements up to the target object.
     * @returns Updated performance attributes, or `undefined` if exhausted.
     */
    nth(skip: number, score?: TaikoScoreInput): TaikoPerformanceAttributes | undefined;
}

/**
 * Creates a stateful {@link TaikoGradualDifficulty} stepper for an osu!taiko beatmap.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Optional mod specification or pre-resolved mod state.
 * @returns An iterable gradual difficulty calculator.
 */
export function createTaikoGradualDifficulty(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): TaikoGradualDifficulty {
    const resolved =
        typeof mods === "object" && mods !== null && !Array.isArray(mods) && "bits" in mods
            ? mods
            : resolveMods(mods, "taiko");

    const bundle = prepareTaikoBeatmap(beatmap, resolved);
    const map = bundle.map;
    const total = map.count;

    const series = buildTaikoDifficultySeries(map, resolved.clockRate, bundle.greatWindow);
    const rhythm = createTaikoRhythmState();
    const reading = createTaikoReadingState();
    const colour = createTaikoColourState();
    const stamina = createTaikoStaminaState(false, map.isOsuConvert);
    const monoStamina = createTaikoStaminaState(true, map.isOsuConvert);

    let cursor = 0;
    let combo = 0;

    /** Advances internal combo and skill states by a single prepared object. */
    function advanceOne(): boolean {
        if (cursor >= total)
            return false;

        const idx = cursor;
        if (map.kind[idx] === TaikoObjectKind.Hit)
            combo++;

        // Difficulty objects start at index 2; the first two map objects only increment combo.
        if (idx >= 2) {
            const diffIdx = idx - 2;
            const rawStamina = evaluateTaikoStamina(series, diffIdx);
            stepTaikoRhythm(rhythm, series, diffIdx, rawStamina);
            stepTaikoReading(reading, series, diffIdx);
            stepTaikoColour(colour, series, diffIdx);
            stepTaikoStamina(stamina, series, diffIdx, rawStamina);
            stepTaikoStamina(monoStamina, series, diffIdx, rawStamina);
        }

        cursor++;
        return true;
    }

    /** Builds a difficulty attributes snapshot from the current accumulated skill states. */
    function snapshot(): TaikoDifficultyAttributes {
        return buildTaikoDifficultyAttributes(
            bundle,
            resolved,
            rhythm,
            reading,
            colour,
            stamina,
            monoStamina,
            combo
        );
    }

    /** Steps forward by one object and returns the resulting snapshot, or `undefined` when done. */
    function next(): TaikoDifficultyAttributes | undefined {
        if (!advanceOne())
            return undefined;

        return snapshot();
    }

    /** Skips `skip` objects and returns the snapshot for the following object, or `undefined`. */
    function nth(skip: number): TaikoDifficultyAttributes | undefined {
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
        /** Number of objects processed so far. */
        get processed() {
            return cursor;
        },
        next,
        nth,
        /** Iterates through all remaining object snapshots until the beatmap ends. */
        [Symbol.iterator](): Iterator<TaikoDifficultyAttributes> {
            return {
                next(): IteratorResult<TaikoDifficultyAttributes> {
                    const value = next();
                    return value === undefined ? {value: undefined, done: true} : {value, done: false};
                }
            };
        }
    };
}

/**
 * Creates a stateful {@link TaikoGradualPerformance} stepper backed by gradual difficulty.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Optional mod specification or pre-resolved mod state.
 * @returns A gradual performance calculator.
 */
export function createTaikoGradualPerformance(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): TaikoGradualPerformance {
    const gradualDiff = createTaikoGradualDifficulty(beatmap, mods);

    return {
        totalObjects: gradualDiff.totalObjects,
        /** Number of objects processed so far. */
        get processed() {
            return gradualDiff.processed;
        },
        /** Advances by one object and computes performance attributes for `score`. */
        next(score?: TaikoScoreInput): TaikoPerformanceAttributes | undefined {
            const attrs = gradualDiff.next();
            return attrs === undefined ? undefined : calculateTaikoPerformance(attrs, score);
        },
        /** Skips `skip` objects, advances one more, and computes performance attributes for `score`. */
        nth(skip: number, score?: TaikoScoreInput): TaikoPerformanceAttributes | undefined {
            const attrs = gradualDiff.nth(skip);
            return attrs === undefined ? undefined : calculateTaikoPerformance(attrs, score);
        }
    };
}