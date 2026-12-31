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

import {bankersRound, clamp} from "../../core/math";
import {hasMod, ModFlag, type ResolvedMods} from "../../core/mods";
import {createXorshift} from "../../core/prng";
import {beatLengthAt} from "../../core/search.ts";
import type {BeatmapData} from "../../core/types";
import {
    emitCirclePattern,
    emitPassThroughObject,
    emitSliderPattern,
    emitSpinnerPattern,
    type ManiaConverterContext,
    PatternFlag
} from "./patterns";
import type {ManiaPreparedMap} from "./types";

// Native maps with CS > 10 split into a dual-stage layout (two stages of floor(CS / 2) keys).
const MAX_STAGE_KEYS = 10;
// Sliding window size used by osu!standard-to-mania conversion to estimate local note density.
const MAX_NOTES_FOR_DENSITY = 7;

/**
 * Prepares a native or osu!standard beatmap for osu!mania difficulty calculation.
 *
 * Resolves the target key count (including key mods `1K`–`9K` and Dual Stage `DS`), seeds
 * the legacy Xorshift PRNG from float32 difficulty stats, converts non-native hit objects into
 * mania patterns, and packs the start-time-sorted results into a compact SoA {@link ManiaPreparedMap}.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Resolved mod flags and mania key override.
 * @returns Prepared mania beatmap with typed-array columns, timings, hold flags, and combo totals.
 */
export function prepareManiaBeatmap(beatmap: BeatmapData, mods: ResolvedMods): ManiaPreparedMap {
    const isNative = beatmap.mode === "mania";
    const isConvert = !isNative;
    const raw = beatmap.objects;
    const n = raw.length;

    // Match osu! C# BeatmapDifficulty float32 storage precision for seed and conversion formulas.
    const hp = Math.fround(beatmap.difficulty.hp);
    const cs = Math.fround(beatmap.difficulty.cs);
    const od = Math.fround(beatmap.difficulty.od);
    const ar = Math.fround(beatmap.difficulty.ar);

    let endTimeObjectCount = 0;
    for (let i = 0; i < n; i++) {
        const k = raw[i].kind;
        if (k === "slider" || k === "spinner" || k === "hold")
            endTimeObjectCount++;
    }

    // --- Stage 1: Determine column count and dual-stage configuration ---
    let targetColumns: number;
    let dual = false;

    if (isNative) {
        targetColumns = Math.max(1, bankersRound(cs) | 0);
        if (targetColumns > MAX_STAGE_KEYS) {
            targetColumns = (targetColumns / 2) | 0;
            dual = true;
        }
    } else {
        targetColumns = inferConvertColumns(n, endTimeObjectCount, bankersRound(cs), bankersRound(od));
        if (mods.maniaKeys > 0)
            targetColumns = mods.maniaKeys;
        if (hasMod(mods, ModFlag.DS))
            dual = true;
    }

    const totalColumns = targetColumns * (dual ? 2 : 1);

    // --- Stage 2: Initialize legacy Xorshift PRNG and converter context ---
    // Exact osu! C# ManiaBeatmapConverter seed formula (int32 truncation with float32 intermediate sums).
    const seed =
        (Math.fround(bankersRound(Math.fround(hp + cs))) | 0) * 20 +
        ((od * 41.2) | 0) +
        (Math.fround(bankersRound(ar)) | 0);

    const conversionDifficulty = computeConversionDifficulty(beatmap, hp, ar);

    const ctx: ManiaConverterContext = {
        beatmap,
        totalColumns,
        // In 8K converts, column 0 is reserved as the special (scratch/turntable) lane.
        randomStart: totalColumns === 8 ? 1 : 0,
        conversionDifficulty,
        rng: createXorshift(seed),
        prev: {mask: 0, colCount: 0, objCount: 0, firstCol: 0},
        out: {columns: [], startTimes: [], endTimes: [], isHolds: []},
        stairType: PatternFlag.Stair
    };

    // Circular buffer of the last 7 note timestamps for computing mean inter-note spacing (density).
    const prevNoteTimes = new Float64Array(MAX_NOTES_FOR_DENSITY);
    let qStart = 0;
    let qEnd = -1;
    let qLen = 0;
    let density = 2147483647;
    let lastTime = 0;
    let lastX = 0;
    let lastY = 0;

    /**
     * Appends a hit timestamp to the 7-note sliding ring buffer and updates `density`
     * (mean time span per note in ms).
     */
    function pushDensityTime(time: number): void {
        qEnd = (qEnd + 1) % MAX_NOTES_FOR_DENSITY;
        if (qLen === MAX_NOTES_FOR_DENSITY)
            qStart = (qStart + 1) % MAX_NOTES_FOR_DENSITY;
        else
            qLen++;

        prevNoteTimes[qEnd] = time;

        if (qLen >= 2)
            density = (prevNoteTimes[qEnd] - prevNoteTimes[qStart]) / qLen;
    }

    // --- Stage 3: Emit native objects or convert osu!standard objects into mania patterns ---
    for (let i = 0; i < n; i++) {
        const obj = raw[i];

        if (obj.kind === "circle") {
            if (isNative) {
                emitPassThroughObject(ctx, obj);
                lastTime = obj.startTime;
                lastX = obj.x;
                lastY = obj.y;
            } else {
                pushDensityTime(obj.startTime);
                emitCirclePattern(ctx, obj, lastTime, lastX, lastY, density);
                lastTime = obj.startTime;
                lastX = obj.x;
                lastY = obj.y;
            }
        } else if (obj.kind === "slider") {
            if (isNative) {
                emitPassThroughObject(ctx, obj);
                lastTime = obj.startTime;
                lastX = obj.x;
                lastY = obj.y;
            } else {
                const {spanCount, segmentDuration} = emitSliderPattern(ctx, obj);
                // Sliders advance density tracking at every span edge (head, repeats, and tail).
                for (let s = 0; s <= spanCount; s++) {
                    const t = obj.startTime + segmentDuration * s;
                    lastTime = t;
                    lastX = obj.x;
                    lastY = obj.y;
                    pushDensityTime(t);
                }
            }
        } else if (obj.kind === "spinner") {
            emitSpinnerPattern(ctx, obj);
            // Spinners sit at playfield center (256, 192) for subsequent circle distance checks.
            lastTime = obj.endTime;
            lastX = 256;
            lastY = 192;
            pushDensityTime(obj.endTime);
        } else {
            emitPassThroughObject(ctx, obj);
            lastTime = obj.endTime;
            lastX = obj.x;
            lastY = obj.y;
            pushDensityTime(obj.endTime);
        }
    }

    let outCols = ctx.out.columns;
    let outStarts = ctx.out.startTimes;
    let outEnds = ctx.out.endTimes;
    let outHolds = ctx.out.isHolds;

    if (hasMod(mods, ModFlag.HO)) {
        const cols = ctx.out.columns;
        const starts = ctx.out.startTimes;
        const holds = ctx.out.isHolds;
        const n = cols.length;

        const nextCols: number[] = [];
        const nextStarts: number[] = [];
        const nextEnds: number[] = [];
        const nextHolds: number[] = [];

        for (let i = 0; i < n; i++) {
            if (holds[i] === 0) {
                nextCols.push(cols[i]);
                nextStarts.push(starts[i]);
                nextEnds.push(starts[i]);
                nextHolds.push(0);
            }
        }
        for (let i = 0; i < n; i++) {
            if (holds[i] !== 0) {
                nextCols.push(cols[i]);
                nextStarts.push(starts[i]);
                nextEnds.push(starts[i]);
                nextHolds.push(0);
            }
        }

        outCols = nextCols;
        outStarts = nextStarts;
        outEnds = nextEnds;
        outHolds = nextHolds;
    } else if (hasMod(mods, ModFlag.IN)) {
        const cols = ctx.out.columns;
        const starts = ctx.out.startTimes;
        const n = cols.length;

        const byCol = new Map<number, number[]>();
        for (let i = 0; i < n; i++) {
            let list = byCol.get(cols[i]);
            if (list === undefined) {
                list = [];
                byCol.set(cols[i], list);
            }
            list.push(starts[i]);
        }

        const nextCols: number[] = [];
        const nextStarts: number[] = [];
        const nextEnds: number[] = [];
        const nextHolds: number[] = [];

        for (const [col, times] of byCol) {
            times.sort((a, b) => a - b);
            for (let i = 0; i < times.length - 1; i++) {
                const start = times[i];
                const nextStart = times[i + 1];
                const rawDuration = nextStart - start;
                const beatLen = beatLengthAt(beatmap.timing, nextStart);
                const duration = Math.max(rawDuration / 2, rawDuration - beatLen / 4);

                nextCols.push(col);
                nextStarts.push(start);
                nextEnds.push(start + duration);
                nextHolds.push(1);
            }
        }

        outCols = nextCols;
        outStarts = nextStarts;
        outEnds = nextEnds;
        outHolds = nextHolds;
    }

    // --- Stage 4: Pack emitted objects into start-time-sorted SoA typed arrays and tally combo ---
    const count = outCols.length;

    let sorted = true;
    for (let i = 1; i < count; i++) {
        if (outStarts[i] < outStarts[i - 1]) {
            sorted = false;
            break;
        }
    }

    const column = new Uint8Array(count);
    const startTime = new Float64Array(count);
    const endTime = new Float64Array(count);
    const isHold = new Uint8Array(count);

    let maxCombo = 0;
    let noteCount = 0;
    let holdCount = 0;

    if (sorted) {
        for (let i = 0; i < count; i++) {
            const st = outStarts[i];
            const et = outEnds[i];
            const hold = outHolds[i];

            column[i] = outCols[i];
            startTime[i] = st;
            endTime[i] = et;
            isHold[i] = hold;

            if (hold !== 0) {
                holdCount++;
                // Hold combo: head + 1 tick per 100 ms of duration.
                maxCombo += 1 + (((et - st) / 100) | 0);
            } else {
                noteCount++;
                maxCombo += 1;
            }
        }
    } else {
        const order = new Int32Array(count);
        for (let i = 0; i < count; i++)
            order[i] = i;

        order.sort((a, b) => outStarts[a] - outStarts[b]);

        for (let i = 0; i < count; i++) {
            const src = order[i];
            const st = outStarts[src];
            const et = outEnds[src];
            const hold = outHolds[src];

            column[i] = outCols[src];
            startTime[i] = st;
            endTime[i] = et;
            isHold[i] = hold;

            if (hold !== 0) {
                holdCount++;
                maxCombo += 1 + (((et - st) / 100) | 0);
            } else {
                noteCount++;
                maxCombo += 1;
            }
        }
    }

    return {
        count,
        totalColumns,
        isConvert,
        maxCombo,
        noteCount,
        holdCount,
        column,
        startTime,
        endTime,
        isHold
    };
}

/**
 * Infers the default osu!mania key count (4K–7K) for a converted osu!standard beatmap
 * based on the ratio of sliders/spinners ("special" objects), Circle Size, and Overall Difficulty.
 */
function inferConvertColumns(
    totalObjects: number,
    endTimeObjectCount: number,
    roundedCs: number,
    roundedOd: number
): number {
    if (totalObjects > 0 && endTimeObjectCount >= 0) {
        const percentSpecial = endTimeObjectCount / totalObjects;

        if (percentSpecial < 0.2)
            return 7;
        if (percentSpecial < 0.3 || roundedCs >= 5)
            return roundedOd > 5 ? 7 : 6;
        if (percentSpecial > 0.6)
            return roundedOd > 4 ? 5 : 4;
    }

    return clamp((roundedOd | 0) + 1, 4, 7);
}

/**
 * Computes osu!'s legacy conversion difficulty scalar (capped at 12) from HP, clamped AR,
 * object count, and break-adjusted drain time in seconds.
 *
 * Used by pattern generators to choose chord-count probability tiers during osu!-to-mania conversion.
 */
function computeConversionDifficulty(beatmap: BeatmapData, hp: number, ar: number): number {
    const objects = beatmap.objects;
    const n = objects.length;

    let totalBreakTime = 0;
    for (let i = 0; i < beatmap.breaks.length; i++)
        totalBreakTime += beatmap.breaks[i].endTime - beatmap.breaks[i].startTime;

    const firstStart = n > 0 ? objects[0].startTime : 0;
    const lastStart = n > 0 ? objects[n - 1].startTime : 0;

    // Integer-second drain time; osu! guards against division by zero with a 10,000 s fallback.
    let drainTime = ((lastStart - firstStart - totalBreakTime) / 1000) | 0;
    if (drainTime === 0)
        drainTime = 10000;

    const value =
        (((Math.fround(hp + clamp(ar, 4, 7)) / 1.5 + (n / drainTime) * 9) / 38) * 5) / 1.15;

    return Math.min(value, 12);
}