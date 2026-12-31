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
import {buildCatchDifficultyAttributes} from "./difficulty";
import {
    buildCatchMovementSeries,
    createCatchMovementState,
    stepCatchMovement
} from "./movement";
import {calculateCatchPerformance} from "./performance";
import {CatchNestedKind, prepareCatchStage} from "./prepare";
import {processCatchStage} from "./processor";
import {
    type CatchDifficultyAttributes,
    CatchObjectKind,
    type CatchPerformanceAttributes,
    type CatchScoreInput
} from "./types";

/**
 * Incremental osu!catch difficulty calculator that yields {@link CatchDifficultyAttributes}
 * after each palpable hit object (fruit or large droplet).
 */
export interface CatchGradualDifficulty extends Iterable<CatchDifficultyAttributes> {
    /** Total number of palpable objects (fruits + large droplets) in the beatmap. */
    readonly totalObjects: number;
    /** Number of palpable objects processed so far (`0 <= processed <= totalObjects`). */
    readonly processed: number;

    /**
     * Advances by one palpable object and returns the updated difficulty attributes,
     * or `undefined` if all objects have already been processed.
     *
     * @returns Snapshot of difficulty attributes up to the current object, or `undefined` when exhausted.
     */
    next(): CatchDifficultyAttributes | undefined;

    /**
     * Skips `skip` palpable objects and returns the difficulty attributes for the object
     * immediately following them (`nth(0)` is equivalent to `next()`).
     *
     * @param skip - Non-negative number of objects to skip before producing a snapshot.
     * @returns Difficulty attributes after advancing `skip + 1` objects, or `undefined` if exhausted.
     */
    nth(skip: number): CatchDifficultyAttributes | undefined;
}

/**
 * Incremental osu!catch performance calculator that computes PP after each palpable hit object
 * using an underlying {@link CatchGradualDifficulty} stepper.
 */
export interface CatchGradualPerformance {
    /** Total number of palpable objects (fruits + large droplets) in the beatmap. */
    readonly totalObjects: number;
    /** Number of palpable objects processed so far (`0 <= processed <= totalObjects`). */
    readonly processed: number;

    /**
     * Advances by one palpable object and calculates performance points for the partial beatmap.
     *
     * @param score - Optional running score statistics up to the current object.
     * @returns Performance attributes up to the current object, or `undefined` when exhausted.
     */
    next(score?: CatchScoreInput): CatchPerformanceAttributes | undefined;

    /**
     * Skips `skip` palpable objects and calculates performance points for the following object.
     *
     * @param skip - Non-negative number of objects to skip before evaluating performance.
     * @param score - Optional running score statistics at the target object.
     * @returns Performance attributes after advancing `skip + 1` objects, or `undefined` if exhausted.
     */
    nth(skip: number, score?: CatchScoreInput): CatchPerformanceAttributes | undefined;
}

/**
 * Creates a gradual osu!catch difficulty calculator that steps through palpable objects one at a time.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Optional mod specification or pre-resolved mods.
 * @returns An iterable {@link CatchGradualDifficulty} stepper.
 * @example
 * ```ts
 * const gradual = createCatchGradualDifficulty(beatmap, "DT");
 * for (const attrs of gradual) {
 *     console.log(gradual.processed, attrs.starRating);
 * }
 * ```
 */
export function createCatchGradualDifficulty(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): CatchGradualDifficulty {
    const resolved =
        typeof mods === "object" && mods !== null && !Array.isArray(mods) && "bits" in mods
            ? mods
            : resolveMods(mods, "catch");

    const stage = prepareCatchStage(beatmap, resolved);
    const map = processCatchStage(stage, resolved);
    const total = map.count;

    const series = buildCatchMovementSeries(map, resolved.clockRate);
    const movement = createCatchMovementState();

    // Collect and sort tiny-droplet timestamps separately: tiny droplets do not advance `totalObjects`
    // or movement strain, so they are folded into the running count as palpable timestamps pass them.
    const tinyTimes = new Float64Array(stage.tinyDropletCount);
    if (stage.tinyDropletCount > 0) {
        let w = 0;
        for (let i = 0; i < stage.nestedCount; i++) {
            if (stage.nestedKind[i] === CatchNestedKind.TinyDroplet)
                tinyTimes[w++] = stage.nestedStartTime[i];
        }
        tinyTimes.sort();
    }

    let cursor = 0;
    let tinyCursor = 0;
    let fruits = 0;
    let droplets = 0;
    let combo = 0;

    /** Advances internal cursors and movement strain by a single palpable object. */
    function advanceOne(): boolean {
        if (cursor >= total)
            return false;

        const idx = cursor;
        if (map.kind[idx] === CatchObjectKind.Fruit)
            fruits++;
        else
            droplets++;
        combo++;

        // Advance tiny-droplet count to include all tiny droplets occurring up to this object's timestamp.
        const curTime = map.startTime[idx];
        while (tinyCursor < tinyTimes.length && tinyTimes[tinyCursor] <= curTime)
            tinyCursor++;

        // Movement transitions are defined between consecutive pairs (idx - 1 -> idx), starting at idx = 1.
        if (idx >= 1)
            stepCatchMovement(movement, series, idx - 1);

        cursor++;
        // Flush any trailing tiny droplets on the final palpable object so full-map totals match.
        if (cursor === total)
            tinyCursor = tinyTimes.length;

        return true;
    }

    /** Builds a difficulty attributes snapshot from the current accumulator state. */
    function snapshot(): CatchDifficultyAttributes {
        return buildCatchDifficultyAttributes(
            resolved,
            stage.approachRate,
            movement,
            combo,
            fruits,
            droplets,
            tinyCursor
        );
    }

    /** Advances by one palpable object and returns the resulting difficulty snapshot. */
    function next(): CatchDifficultyAttributes | undefined {
        if (!advanceOne())
            return undefined;

        return snapshot();
    }

    /** Skips `skip` palpable objects and returns the snapshot for the following object. */
    function nth(skip: number): CatchDifficultyAttributes | undefined {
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
        /** Number of palpable objects processed so far. */
        get processed() {
            return cursor;
        },
        next,
        nth,
        /** Returns a standard iterator that yields difficulty attributes for each remaining object. */
        [Symbol.iterator](): Iterator<CatchDifficultyAttributes> {
            return {
                /** Advances the iterator by one palpable object. */
                next(): IteratorResult<CatchDifficultyAttributes> {
                    const value = next();
                    return value === undefined ? {value: undefined, done: true} : {value, done: false};
                }
            };
        }
    };
}

/**
 * Creates a gradual osu!catch performance calculator that evaluates PP step-by-step across
 * palpable hit objects.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Optional mod specification or pre-resolved mods.
 * @returns A {@link CatchGradualPerformance} stepper.
 * @example
 * ```ts
 * const gradualPP = createCatchGradualPerformance(beatmap, "HD");
 * const atFifty = gradualPP.nth(49, { maxCombo: 50, misses: 0 });
 * ```
 */
export function createCatchGradualPerformance(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): CatchGradualPerformance {
    const gradualDiff = createCatchGradualDifficulty(beatmap, mods);

    return {
        totalObjects: gradualDiff.totalObjects,
        /** Number of palpable objects processed so far. */
        get processed() {
            return gradualDiff.processed;
        },
        /** Advances by one palpable object and computes performance for the given partial score. */
        next(score?: CatchScoreInput): CatchPerformanceAttributes | undefined {
            const attrs = gradualDiff.next();
            return attrs === undefined ? undefined : calculateCatchPerformance(attrs, score);
        },
        /** Skips `skip` palpable objects and computes performance at the following object. */
        nth(skip: number, score?: CatchScoreInput): CatchPerformanceAttributes | undefined {
            const attrs = gradualDiff.nth(skip);
            return attrs === undefined ? undefined : calculateCatchPerformance(attrs, score);
        }
    };
}