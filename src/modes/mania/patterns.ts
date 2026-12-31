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

import {getSliderCurve} from "../../core/curve/slider-curve";
import {bankersRound, clamp, distance, toInt32} from "../../core/math";
import {nextFloat, nextIntRange, type XorshiftState} from "../../core/prng";
import {adjustedBeatLength} from "../../core/scaling";
import {beatLengthAt, isKiaiAt} from "../../core/search";
import {
    type BeatmapData,
    type CircleObject,
    type MapObject,
    type SliderObject,
    SoundFlag,
    type SpinnerObject
} from "../../core/types";

/**
 * Bitmask flags matching osu! C# `PatternType`, steering how osu!standard objects
 * are converted into osu!mania columns, chords, mirrors, and staircases.
 */
export const PatternFlag = {
    None: 0,
    ForceStack: 1 << 0,
    ForceNotStack: 1 << 1,
    KeepSingle: 1 << 2,
    LowProbability: 1 << 3,
    Mirror: 1 << 7,
    Reverse: 1 << 8,
    Cycle: 1 << 9,
    Stair: 1 << 10,
    ReverseStair: 1 << 11,
    Gathered: 1 << 12
} as const;
export type PatternFlag = (typeof PatternFlag)[keyof typeof PatternFlag];

interface PatternSummary {
    mask: number;
    colCount: number;
    objCount: number;
    firstCol: number;
}

interface ManiaPatternOutput {
    readonly columns: number[];
    readonly startTimes: number[];
    readonly endTimes: number[];
    readonly isHolds: number[];
}

/**
 * Shared mutable conversion state threaded across all pattern emitters during
 * osu!mania beatmap preparation (key layout, legacy PRNG state, previous pattern mask, and output buffers).
 */
export interface ManiaConverterContext {
    readonly beatmap: BeatmapData;
    readonly totalColumns: number;
    readonly randomStart: number;
    readonly conversionDifficulty: number;
    readonly rng: XorshiftState;
    readonly prev: PatternSummary;
    readonly out: ManiaPatternOutput;
    stairType: number;
}

interface PatternDraft {
    len: number;
    mask: number;
    colCount: number;
    readonly cols: number[];
    readonly starts: number[];
    readonly ends: number[];
    readonly holds: number[];
}

/** Allocates an empty scratch buffer for building a single converted pattern before flushing. */
function createDraft(): PatternDraft {
    return {len: 0, mask: 0, colCount: 0, cols: [], starts: [], ends: [], holds: []};
}

/** Appends a single note or hold into `draft` and updates its occupied-column bitmask and distinct column count. */
function pushDraft(
    draft: PatternDraft,
    column: number,
    startTime: number,
    endTime: number,
    isHold: number
): void {
    const idx = draft.len++;
    draft.cols[idx] = column;
    draft.starts[idx] = startTime;
    draft.ends[idx] = endTime;
    draft.holds[idx] = isHold;

    const bit = 1 << column;
    if ((draft.mask & bit) === 0) {
        draft.mask |= bit;
        draft.colCount++;
    }
}

/** Appends all notes from `draft` into the flat output arrays on the converter context. */
function flushDraftToOutput(draft: PatternDraft, out: ManiaPatternOutput): void {
    for (let i = 0; i < draft.len; i++) {
        out.columns.push(draft.cols[i]);
        out.startTimes.push(draft.starts[i]);
        out.endTimes.push(draft.ends[i]);
        out.isHolds.push(draft.holds[i]);
    }
}

/** Records `draft`'s column mask, counts, and leading column as the previous-pattern summary for subsequent notes. */
function setPrevFromDraft(prev: PatternSummary, draft: PatternDraft): void {
    prev.mask = draft.mask;
    prev.colCount = draft.colCount;
    prev.objCount = draft.len;
    prev.firstCol = draft.len > 0 ? draft.cols[0] : 0;
}

/**
 * Maps an osu! playfield X coordinate (`0..512` osu!px) to a mania column index.
 *
 * Mirrors osu! C# `PatternGenerator.GetColumn` float32 division semantics. When `allowSpecial`
 * is enabled on an 8K stage, column 0 is reserved as the special lane and X is mapped across columns `1..7`.
 */
function mapXToColumn(
    position: number,
    totalColumns: number,
    allowSpecial: boolean
): number {
    const pos = Math.fround(position);

    if (allowSpecial && totalColumns === 8) {
        const divisor = Math.fround(512 / 7);
        return clamp(Math.fround(Math.floor(Math.fround(pos / divisor))) | 0, 0, 6) + 1;
    }

    const divisor = Math.fround(512 / totalColumns);
    return clamp(Math.fround(Math.floor(Math.fround(pos / divisor))) | 0, 0, totalColumns - 1);
}

/**
 * Emits a native osu!mania hit object directly into the output buffers without osu!-to-mania conversion.
 *
 * Maps `obj.x` across all `totalColumns` (no 8K special lane exclusion) and converts holds,
 * spinners, and legacy native sliders into mania hold notes.
 *
 * @param ctx - Converter context holding column layout and output arrays.
 * @param obj - Native beatmap hit object.
 */
export function emitPassThroughObject(ctx: ManiaConverterContext, obj: MapObject): void {
    const column = mapXToColumn(obj.x, ctx.totalColumns, false);

    if (obj.kind === "hold" || obj.kind === "spinner") {
        ctx.out.columns.push(column);
        ctx.out.startTimes.push(obj.startTime);
        ctx.out.endTimes.push(obj.endTime);
        ctx.out.isHolds.push(1);
    } else if (obj.kind === "slider") {
        const curve = getSliderCurve(obj, false);
        const beatLength = beatLengthAt(ctx.beatmap.timing, obj.startTime);
        const sv = clamp(obj.sliderVelocity, 0.1, 10);
        const velocity = (100 * ctx.beatmap.difficulty.sliderMultiplier * sv) / beatLength;
        const duration = ((obj.repeats + 1) * curve.distance) / velocity;
        ctx.out.columns.push(column);
        ctx.out.startTimes.push(obj.startTime);
        ctx.out.endTimes.push(obj.startTime + duration);
        ctx.out.isHolds.push(1);
    } else {
        ctx.out.columns.push(column);
        ctx.out.startTimes.push(obj.startTime);
        ctx.out.endTimes.push(obj.startTime);
        ctx.out.isHolds.push(0);
    }
}

/**
 * Converts an osu!standard hit circle into an osu!mania pattern based on temporal separation,
 * spatial distance from the previous object, local density, kiai state, and hitsounds.
 *
 * @param ctx - Converter context (PRNG, previous pattern, staircase direction, and output buffers).
 * @param obj - Source osu!standard circle object.
 * @param prevTime - Timestamp of the previous note/slider-edge/spinner-end in ms.
 * @param prevX - Previous object's X coordinate in osu!px.
 * @param prevY - Previous object's Y coordinate in osu!px.
 * @param density - Sliding-window mean inter-note interval in ms.
 */
export function emitCirclePattern(
    ctx: ManiaConverterContext,
    obj: CircleObject,
    prevTime: number,
    prevX: number,
    prevY: number,
    density: number
): void {
    const timing = ctx.beatmap.timing;
    const beatLength = beatLengthAt(timing, obj.startTime);
    const kiai = isKiaiAt(timing, obj.startTime);
    const posSep = distance(prevX, prevY, obj.x, obj.y);
    const timeSep = obj.startTime - prevTime;

    let convertType: number = PatternFlag.None;

    // --- Stage 1: Classify rhythm/spacing into PatternFlag rules (osu! C# HitObjectPatternGenerator) ---
    if (timeSep <= 80)
        convertType |= PatternFlag.ForceNotStack | PatternFlag.KeepSingle;
    else if (timeSep <= 95)
        convertType |= PatternFlag.ForceNotStack | PatternFlag.KeepSingle | ctx.stairType;
    else if (timeSep <= 105)
        convertType |= PatternFlag.ForceNotStack | PatternFlag.LowProbability;
    else if (timeSep <= 125)
        convertType |= PatternFlag.ForceNotStack;
    else if (timeSep <= 135 && posSep < 20)
        convertType |= PatternFlag.Cycle | PatternFlag.KeepSingle;
    else if (timeSep <= 150 && posSep < 20)
        convertType |= PatternFlag.ForceStack | PatternFlag.LowProbability;
    else if (posSep < 20 && density >= beatLength / 2.5)
        convertType |= PatternFlag.Reverse | PatternFlag.LowProbability;
    else if (!(density < beatLength / 2.5 || kiai))
        convertType |= PatternFlag.LowProbability;

    // Hitsound modifiers: Finish triggers symmetric mirroring (except 8K); Clap packs notes contiguously.
    const hasFinish = (obj.soundFlags & SoundFlag.Finish) !== 0;
    const hasClap = (obj.soundFlags & SoundFlag.Clap) !== 0;

    if ((convertType & PatternFlag.KeepSingle) === 0) {
        if (hasFinish && ctx.totalColumns !== 8)
            convertType |= PatternFlag.Mirror;
        else if (hasClap)
            convertType |= PatternFlag.Gathered;
    }

    // --- Stage 2: Generate notes and flip staircase direction upon reaching stage edges ---
    const draft = generateCircleCore(ctx, obj, convertType, hasClap, hasFinish);

    for (let i = 0; i < draft.len; i++) {
        const col = draft.cols[i];
        if ((convertType & PatternFlag.Stair) !== 0 && col === ctx.totalColumns - 1)
            ctx.stairType = PatternFlag.ReverseStair;
        if ((convertType & PatternFlag.ReverseStair) !== 0 && col === ctx.randomStart)
            ctx.stairType = PatternFlag.Stair;
    }

    flushDraftToOutput(draft, ctx.out);
    setPrevFromDraft(ctx.prev, draft);
}

/**
 * Converts an osu!standard slider into osu!mania tap notes, staircases, chords, or hold notes
 * according to span count, integer segment duration, and conversion difficulty.
 *
 * @param ctx - Converter context holding beatmap timing, PRNG, and output buffers.
 * @param obj - Source osu!standard slider object.
 * @returns The slider's `spanCount` and integer `segmentDuration` (ms) for caller density tracking.
 */
export function emitSliderPattern(
    ctx: ManiaConverterContext,
    obj: SliderObject
): { readonly spanCount: number; readonly segmentDuration: number } {
    const timing = ctx.beatmap.timing;
    const kiai = isKiaiAt(timing, obj.startTime);
    let convertType: number = kiai ? PatternFlag.None : PatternFlag.LowProbability;

    // Match osu! C# DistanceObjectPatternGenerator integer truncation for start/end/segment times.
    const rawBeatLength = beatLengthAt(timing, obj.startTime);
    const beatLength = adjustedBeatLength(
        clamp(obj.sliderVelocity, 0.1, 10), rawBeatLength, "mania"
    );
    const spanCount = obj.repeats + 1;
    const startTime = toInt32(bankersRound(obj.startTime));
    const dist = obj.expectedDistance ?? 0;
    const endTime = toInt32(
        Math.floor(
            startTime +
            (dist * beatLength * spanCount * 0.01) / ctx.beatmap.difficulty.sliderMultiplier
        )
    );
    const segmentDuration = ((endTime - startTime) / spanCount) | 0;

    const draft = createDraft();
    const totalCols = ctx.totalColumns;
    const convDiff = ctx.conversionDifficulty;

    // --- Stage 1: Dispatch slider shape by key count, span count, segment speed, and difficulty ---
    if (totalCols === 1) {
        addSliderNote(draft, 0, startTime, endTime);
    } else if (spanCount > 1) {
        if (segmentDuration <= 90)
            fillRandomHoldNotes(ctx, draft, startTime, endTime, 1);
        else if (segmentDuration <= 120) {
            convertType |= PatternFlag.ForceNotStack;
            fillSliderRandomNotes(ctx, draft, obj.x, convertType, startTime, segmentDuration, spanCount + 1);
        } else if (segmentDuration <= 160)
            fillSliderStair(ctx, draft, obj.x, startTime, segmentDuration, spanCount);
        else if (segmentDuration <= 200 && convDiff > 3)
            fillSliderMultipleNotes(ctx, draft, obj.x, startTime, segmentDuration, spanCount);
        else if (endTime - startTime >= 4000)
            fillSliderNRandomNotes(ctx, draft, obj, convertType, startTime, endTime, segmentDuration, 0.23, 0, 0);
        else if (segmentDuration > 400 && spanCount < totalCols - 1 - ctx.randomStart)
            fillSliderTiledHolds(ctx, draft, obj.x, convertType, startTime, segmentDuration, spanCount);
        else
            fillSliderHoldAndNormals(ctx, draft, obj, convertType, startTime, endTime, segmentDuration, spanCount);
    } else if (segmentDuration <= 110) {
        if (ctx.prev.colCount < totalCols)
            convertType |= PatternFlag.ForceNotStack;
        else
            convertType &= ~PatternFlag.ForceNotStack;

        fillSliderRandomNotes(
            ctx,
            draft,
            obj.x,
            convertType,
            startTime,
            segmentDuration,
            segmentDuration < 80 ? 1 : 2
        );
    } else if (convDiff > 6.5) {
        if ((convertType & PatternFlag.LowProbability) !== 0)
            fillSliderNRandomNotes(ctx, draft, obj, convertType, startTime, endTime, segmentDuration, 0.78, 0.3, 0);
        else
            fillSliderNRandomNotes(ctx, draft, obj, convertType, startTime, endTime, segmentDuration, 0.85, 0.36, 0.03);
    } else if (convDiff > 4) {
        if ((convertType & PatternFlag.LowProbability) !== 0)
            fillSliderNRandomNotes(ctx, draft, obj, convertType, startTime, endTime, segmentDuration, 0.43, 0.08, 0);
        else
            fillSliderNRandomNotes(ctx, draft, obj, convertType, startTime, endTime, segmentDuration, 0.56, 0.18, 0);
    } else if (convDiff > 2.5) {
        if ((convertType & PatternFlag.LowProbability) !== 0)
            fillSliderNRandomNotes(ctx, draft, obj, convertType, startTime, endTime, segmentDuration, 0.3, 0, 0);
        else
            fillSliderNRandomNotes(ctx, draft, obj, convertType, startTime, endTime, segmentDuration, 0.37, 0.08, 0);
    } else if ((convertType & PatternFlag.LowProbability) !== 0)
        fillSliderNRandomNotes(ctx, draft, obj, convertType, startTime, endTime, segmentDuration, 0.17, 0, 0);
    else
        fillSliderNRandomNotes(ctx, draft, obj, convertType, startTime, endTime, segmentDuration, 0.27, 0, 0);

    // --- Stage 2: Flush pattern and record only notes ending at `endTime` in `ctx.prev` ---
    if (draft.len === 1) {
        flushDraftToOutput(draft, ctx.out);
        setPrevFromDraft(ctx.prev, draft);
    } else {
        // Mirrors osu! C# splitting out objects whose endTime matches the slider end so subsequent
        // ForceNotStack/Reverse checks reference the slider's terminating columns.
        const endDraft = createDraft();

        for (let i = 0; i < draft.len; i++) {
            if (endTime !== toInt32(bankersRound(draft.ends[i]))) {
                ctx.out.columns.push(draft.cols[i]);
                ctx.out.startTimes.push(draft.starts[i]);
                ctx.out.endTimes.push(draft.ends[i]);
                ctx.out.isHolds.push(draft.holds[i]);
            } else
                pushDraft(endDraft, draft.cols[i], draft.starts[i], draft.ends[i], draft.holds[i]);
        }

        flushDraftToOutput(endDraft, ctx.out);
        setPrevFromDraft(ctx.prev, endDraft);
    }

    return {spanCount, segmentDuration};
}

/**
 * Converts an osu!standard spinner into a single mania hold note (when duration >= 100 ms)
 * or tap note. Short spinners (< 1000 ms) with a Finish hitsound in 8K map to special column 0.
 *
 * @param ctx - Converter context.
 * @param obj - Source spinner object.
 */
export function emitSpinnerPattern(ctx: ManiaConverterContext, obj: SpinnerObject): void {
    const endTime = toInt32(obj.endTime);
    const forceNotStack = ctx.prev.colCount !== ctx.totalColumns;
    const isHold = endTime - obj.startTime >= 100 ? 1 : 0;

    let column: number;
    if (
        ctx.totalColumns === 8 &&
        (obj.soundFlags & SoundFlag.Finish) !== 0 &&
        endTime - obj.startTime < 1000
    ) {
        column = 0;
    } else {
        const lower = ctx.totalColumns === 8 ? ctx.randomStart : 0;
        const initial = nextIntRange(ctx.rng, lower, ctx.totalColumns);
        const forbidden = forceNotStack ? ctx.prev.mask : 0;
        column = findAvailableColumn(initial, lower, ctx.totalColumns, forbidden, ctx.rng, false);
    }

    ctx.out.columns.push(column);
    ctx.out.startTimes.push(obj.startTime);
    ctx.out.endTimes.push(isHold !== 0 ? endTime : obj.startTime);
    ctx.out.isHolds.push(isHold);
}

/**
 * Evaluates circle pattern priority rules (1K, Reverse, Cycle, ForceStack, Stair/ReverseStair,
 * KeepSingle, Mirror, and conversion-difficulty Random chord tiers) to populate a {@link PatternDraft}.
 */
function generateCircleCore(
    ctx: ManiaConverterContext,
    obj: CircleObject,
    convertType: number,
    hasClap: boolean,
    hasFinish: boolean
): PatternDraft {
    const draft = createDraft();
    const totalCols = ctx.totalColumns;
    const randStart = ctx.randomStart;
    const prev = ctx.prev;

    if (totalCols === 1) {
        pushDraft(draft, 0, obj.startTime, obj.startTime, 0);
        return draft;
    }

    const lastColumn = prev.firstCol;

    // Reverse mirrors every column from the previous pattern across the non-special lanes.
    if ((convertType & PatternFlag.Reverse) !== 0 && prev.objCount > 0) {
        for (let i = randStart; i < totalCols; i++) {
            if ((prev.mask & (1 << i)) !== 0)
                pushDraft(draft, randStart + totalCols - i - 1, obj.startTime, obj.startTime, 0);
        }

        return draft;
    }

    // Cycle reflects a single non-center, non-special note to the opposite side of the stage.
    if (
        (convertType & PatternFlag.Cycle) !== 0 &&
        prev.objCount === 1 &&
        (totalCols !== 8 || lastColumn !== 0) &&
        (totalCols % 2 === 0 || lastColumn !== ((totalCols / 2) | 0))
    ) {
        pushDraft(draft, randStart + totalCols - lastColumn - 1, obj.startTime, obj.startTime, 0);
        return draft;
    }

    // ForceStack repeats the exact same column(s) as the previous pattern (jacks).
    if ((convertType & PatternFlag.ForceStack) !== 0 && prev.objCount > 0) {
        for (let i = randStart; i < totalCols; i++) {
            if ((prev.mask & (1 << i)) !== 0)
                pushDraft(draft, i, obj.startTime, obj.startTime, 0);
        }

        return draft;
    }

    // Stair / ReverseStair steps one lane right or left from a single previous note, wrapping on bounds.
    if (prev.objCount === 1) {
        if ((convertType & PatternFlag.Stair) !== 0) {
            let target = lastColumn + 1;
            if (target === totalCols)
                target = randStart;

            pushDraft(draft, target, obj.startTime, obj.startTime, 0);
            return draft;
        }

        if ((convertType & PatternFlag.ReverseStair) !== 0) {
            let target = lastColumn - 1;
            if (target === randStart - 1)
                target = totalCols - 1;

            pushDraft(draft, target, obj.startTime, obj.startTime, 0);
            return draft;
        }
    }

    if ((convertType & PatternFlag.KeepSingle) !== 0) {
        fillCircleRandomNotes(ctx, draft, obj, convertType, 1);
        return draft;
    }

    const convDiff = ctx.conversionDifficulty;
    const hasSpecial = hasClap && hasFinish;

    if ((convertType & PatternFlag.Mirror) !== 0) {
        if (convDiff > 6.5)
            return generateCircleMirrored(ctx, obj, convertType, hasClap, hasSpecial, 0.12, 0.38, 0.12);
        if (convDiff > 4)
            return generateCircleMirrored(ctx, obj, convertType, hasClap, hasSpecial, 0.12, 0.17, 0);

        return generateCircleMirrored(ctx, obj, convertType, hasClap, hasSpecial, 0.12, 0, 0);
    }

    const lowProb = (convertType & PatternFlag.LowProbability) !== 0;

    if (convDiff > 6.5) {
        return lowProb
            ? generateCircleRandom(ctx, obj, convertType, hasClap, hasSpecial, 0.78, 0.42, 0, 0)
            : generateCircleRandom(ctx, obj, convertType, hasClap, hasSpecial, 1, 0.62, 0, 0);
    }

    if (convDiff > 4) {
        return lowProb
            ? generateCircleRandom(ctx, obj, convertType, hasClap, hasSpecial, 0.35, 0.08, 0, 0)
            : generateCircleRandom(ctx, obj, convertType, hasClap, hasSpecial, 0.52, 0.15, 0, 0);
    }

    if (convDiff > 2) {
        return lowProb
            ? generateCircleRandom(ctx, obj, convertType, hasClap, hasSpecial, 0.18, 0, 0, 0)
            : generateCircleRandom(ctx, obj, convertType, hasClap, hasSpecial, 0.45, 0, 0, 0);
    }

    return generateCircleRandom(ctx, obj, convertType, hasClap, hasSpecial, 0, 0, 0, 0);
}

/**
 * Generates a left-right symmetric chord for a circle with the `Mirror` flag.
 *
 * Falls back to {@link generateCircleRandom} if `ForceNotStack` is active, applies per-key-count
 * probability clamps, places mirrored pairs on each half of the stage, optionally adds a centre
 * note on odd key counts, and appends a column-0 note for 8K special (Clap + Finish) hitsounds.
 */
function generateCircleMirrored(
    ctx: ManiaConverterContext,
    obj: CircleObject,
    convertType: number,
    hasClap: boolean,
    hasSpecial: boolean,
    centreProb: number,
    p2: number,
    p3: number
): PatternDraft {
    if ((convertType & PatternFlag.ForceNotStack) !== 0) {
        return generateCircleRandom(
            ctx,
            obj,
            convertType,
            hasClap,
            hasSpecial,
            Math.fround(1 / 2) + p2 / 2,
            p2,
            (p2 + p3) / 2,
            p3
        );
    }

    const totalCols = ctx.totalColumns;
    const randStart = ctx.randomStart;

    switch (totalCols) {
        case 2:
            centreProb = 0;
            p2 = 0;
            p3 = 0;
            break;
        case 3:
            centreProb = Math.min(centreProb, 0.03);
            p2 = 0;
            p3 = 0;
            break;
        case 4:
            centreProb = 0;
            p2 = 1 - Math.max((1 - p2) * 2, 0.8);
            p3 = 0;
            break;
        case 5:
            centreProb = Math.min(centreProb, 0.03);
            p3 = 0;
            break;
        case 6:
            centreProb = 0;
            p2 = 1 - Math.max((1 - p2) * 2, 0.5);
            p3 = 1 - Math.max((1 - p3) * 2, 0.85);
            break;
    }

    p2 = clamp(p2, 0, 1);
    p3 = clamp(p3, 0, 1);

    // Draw centre roll before note count to match exact osu! C# PRNG call sequence.
    const centreValue = nextFloat(ctx.rng);
    const noteCount = drawNoteCount(ctx.rng, p2, p3);
    const addToCentre = totalCols % 2 !== 0 && noteCount !== 3 && centreValue > 1 - centreProb;

    const draft = createDraft();
    const colLimit = ((totalCols % 2 === 0 ? totalCols : totalCols - 1) / 2) | 0;
    let nextColumn = nextIntRange(ctx.rng, randStart, colLimit);

    for (let i = 0; i < noteCount; i++) {
        nextColumn = findAvailableColumn(nextColumn, randStart, colLimit, draft.mask, ctx.rng, false);
        pushDraft(draft, nextColumn, obj.startTime, obj.startTime, 0);
        pushDraft(draft, randStart + totalCols - nextColumn - 1, obj.startTime, obj.startTime, 0);
    }

    if (addToCentre)
        pushDraft(draft, (totalCols / 2) | 0, obj.startTime, obj.startTime, 0);

    if (randStart > 0 && hasSpecial)
        pushDraft(draft, 0, obj.startTime, obj.startTime, 0);

    return draft;
}

/**
 * Generates a random chord of 1–5 tap notes for a circle, capping chord size by key count,
 * forcing at least a 2-note chord on Clap hitsounds, and adding special lane 0 on 8K Clap + Finish.
 */
function generateCircleRandom(
    ctx: ManiaConverterContext,
    obj: CircleObject,
    convertType: number,
    hasClap: boolean,
    hasSpecial: boolean,
    p2: number,
    p3: number,
    p4: number,
    p5: number
): PatternDraft {
    switch (ctx.totalColumns) {
        case 2:
            p2 = 0;
            p3 = 0;
            p4 = 0;
            p5 = 0;
            break;
        case 3:
            p2 = Math.min(p2, 0.1);
            p3 = 0;
            p4 = 0;
            p5 = 0;
            break;
        case 4:
            p2 = Math.min(p2, 0.23);
            p3 = Math.min(p3, 0.04);
            p4 = 0;
            p5 = 0;
            break;
        case 5:
            p3 = Math.min(p3, 0.15);
            p4 = Math.min(p4, 0.03);
            p5 = 0;
            break;
    }

    if (hasClap)
        p2 = 1;

    const noteCount = drawNoteCount(ctx.rng, p2, p3, p4, p5);
    const draft = createDraft();
    fillCircleRandomNotes(ctx, draft, obj, convertType, noteCount);

    if (ctx.randomStart > 0 && hasSpecial)
        pushDraft(draft, 0, obj.startTime, obj.startTime, 0);

    return draft;
}

/**
 * Places `noteCount` circle tap notes into `draft`, starting from the circle's X-mapped column
 * and avoiding collisions with the current chord (and `ctx.prev` when `ForceNotStack` is set).
 */
function fillCircleRandomNotes(
    ctx: ManiaConverterContext,
    draft: PatternDraft,
    obj: CircleObject,
    convertType: number,
    noteCount: number
): void {
    const allowStacking = (convertType & PatternFlag.ForceNotStack) === 0;
    const gathered = (convertType & PatternFlag.Gathered) !== 0;

    if (!allowStacking)
        noteCount = Math.min(noteCount, ctx.totalColumns - ctx.randomStart - ctx.prev.colCount);

    let nextColumn = mapXToColumn(obj.x, ctx.totalColumns, true);

    for (let i = 0; i < noteCount; i++) {
        const forbidden = allowStacking ? draft.mask : draft.mask | ctx.prev.mask;
        nextColumn = findAvailableColumn(
            nextColumn,
            ctx.randomStart,
            ctx.totalColumns,
            forbidden,
            ctx.rng,
            gathered
        );
        pushDraft(draft, nextColumn, obj.startTime, obj.startTime, 0);
    }
}

/** Appends a slider-derived note to `draft`, marking it as a hold whenever `startTime !== endTime`. */
function addSliderNote(
    draft: PatternDraft,
    column: number,
    startTime: number,
    endTime: number
): void {
    pushDraft(draft, column, startTime, endTime, startTime === endTime ? 0 : 1);
}

/** Returns the per-node hitsound bitmask for a slider span edge at `time`, falling back to `obj.soundFlags`. */
function sliderNodeSoundFlags(
    obj: SliderObject,
    time: number,
    startTime: number,
    segmentDuration: number
): number {
    const nodeFlags = obj.nodeSoundFlags;
    if (nodeFlags === undefined || nodeFlags.length === 0)
        return obj.soundFlags;

    const index = segmentDuration === 0 ? 0 : ((time - startTime) / segmentDuration) | 0;
    return index >= 0 && index < nodeFlags.length ? nodeFlags[index] : obj.soundFlags;
}

/**
 * Places `noteCount` simultaneous hold notes spanning `[startTime, endTime]`, prioritizing
 * columns not occupied by `ctx.prev` before permitting stacked columns.
 */
function fillRandomHoldNotes(
    ctx: ManiaConverterContext,
    draft: PatternDraft,
    startTime: number,
    endTime: number,
    noteCount: number
): void {
    const usableColumns = ctx.totalColumns - ctx.randomStart - ctx.prev.colCount;
    let nextColumn = nextIntRange(ctx.rng, ctx.randomStart, ctx.totalColumns);
    const firstLimit = Math.min(usableColumns, noteCount);

    for (let i = 0; i < firstLimit; i++) {
        nextColumn = findAvailableColumn(
            nextColumn,
            ctx.randomStart,
            ctx.totalColumns,
            draft.mask | ctx.prev.mask,
            ctx.rng,
            false
        );
        addSliderNote(draft, nextColumn, startTime, endTime);
    }

    // Any remaining holds beyond unstacked capacity only avoid colliding with the current chord.
    for (let i = 0; i < noteCount - usableColumns; i++) {
        nextColumn = findAvailableColumn(
            nextColumn,
            ctx.randomStart,
            ctx.totalColumns,
            draft.mask,
            ctx.rng,
            false
        );
        addSliderNote(draft, nextColumn, startTime, endTime);
    }
}

/**
 * Emits a sequence of `noteCount` tap notes spaced by `segmentDuration`, avoiding consecutive
 * same-column repeats and optionally avoiding `ctx.prev` on the first note.
 */
function fillSliderRandomNotes(
    ctx: ManiaConverterContext,
    draft: PatternDraft,
    objX: number,
    convertType: number,
    startTime: number,
    segmentDuration: number,
    noteCount: number
): void {
    let nextColumn = mapXToColumn(objX, ctx.totalColumns, true);

    if ((convertType & PatternFlag.ForceNotStack) !== 0 && ctx.prev.colCount < ctx.totalColumns) {
        nextColumn = findAvailableColumn(
            nextColumn,
            ctx.randomStart,
            ctx.totalColumns,
            ctx.prev.mask,
            ctx.rng,
            false
        );
    }

    let lastColumn = nextColumn;
    let t = startTime;

    for (let i = 0; i < noteCount; i++) {
        addSliderNote(draft, nextColumn, t, t);
        nextColumn = findAvailableColumn(
            nextColumn,
            ctx.randomStart,
            ctx.totalColumns,
            (1 << lastColumn),
            ctx.rng,
            false
        );
        lastColumn = nextColumn;
        t += segmentDuration;
    }
}

/**
 * Emits a bouncing staircase of `spanCount + 1` tap notes along a fast repeating slider,
 * picking an initial left/right direction via PRNG and reflecting at stage edges.
 */
function fillSliderStair(
    ctx: ManiaConverterContext,
    draft: PatternDraft,
    objX: number,
    startTime: number,
    segmentDuration: number,
    spanCount: number
): void {
    let column = mapXToColumn(objX, ctx.totalColumns, true);
    let increasing = nextFloat(ctx.rng) > 0.5;
    let t = startTime;

    for (let i = 0; i <= spanCount; i++) {
        addSliderNote(draft, column, t, t);
        t += segmentDuration;

        if (increasing) {
            if (column >= ctx.totalColumns - 1) {
                increasing = false;
                column--;
            } else
                column++;
        } else if (column <= ctx.randomStart) {
            increasing = true;
            column++;
        } else
            column--;
    }
}

/**
 * Emits paired tap-note chords across each span edge of a mid-speed repeating slider,
 * preserving osu! C#'s legacy 4K–8K wraparound offset quirk.
 */
function fillSliderMultipleNotes(
    ctx: ManiaConverterContext,
    draft: PatternDraft,
    objX: number,
    startTime: number,
    segmentDuration: number,
    spanCount: number
): void {
    const totalCols = ctx.totalColumns;
    const randStart = ctx.randomStart;
    // Legacy osu! stable bug preserved in lazer for 4K–8K beatmaps: narrows interval & shifts wrap by +1.
    const legacy = totalCols >= 4 && totalCols <= 8;
    const interval = nextIntRange(ctx.rng, 1, totalCols - (legacy ? 1 : 0));

    let nextColumn = mapXToColumn(objX, totalCols, true);
    let t = startTime;

    for (let i = 0; i <= spanCount; i++) {
        addSliderNote(draft, nextColumn, t, t);
        nextColumn += interval;
        if (nextColumn >= totalCols - randStart)
            nextColumn = nextColumn - totalCols - randStart + (legacy ? 1 : 0);

        nextColumn += randStart;

        if (totalCols > 2)
            addSliderNote(draft, nextColumn, t, t);

        nextColumn = nextIntRange(ctx.rng, randStart, totalCols);
        t += segmentDuration;
    }
}

/**
 * Generates 1–4 simultaneous hold notes for a slider after applying key-count chord caps
 * and forcing at least 2 holds when a Clap or Finish hitsound is present outside LowProbability.
 */
function fillSliderNRandomNotes(
    ctx: ManiaConverterContext,
    draft: PatternDraft,
    obj: SliderObject,
    convertType: number,
    startTime: number,
    endTime: number,
    segmentDuration: number,
    p2: number,
    p3: number,
    p4: number
): void {
    switch (ctx.totalColumns) {
        case 2:
            p2 = 0;
            p3 = 0;
            p4 = 0;
            break;
        case 3:
            p2 = Math.min(p2, 0.1);
            p3 = 0;
            p4 = 0;
            break;
        case 4:
            p2 = Math.min(p2, 0.3);
            p3 = Math.min(p3, 0.04);
            p4 = 0;
            break;
        case 5:
            p2 = Math.min(p2, 0.34);
            p3 = Math.min(p3, 0.1);
            p4 = Math.min(p4, 0.03);
            break;
    }

    const doubleMask = SoundFlag.Clap | SoundFlag.Finish;
    const nodeFlags = sliderNodeSoundFlags(obj, startTime, startTime, segmentDuration);
    const canGenerateTwoNotes =
        (convertType & PatternFlag.LowProbability) === 0 &&
        ((obj.soundFlags & doubleMask) !== 0 || (nodeFlags & doubleMask) !== 0);

    if (canGenerateTwoNotes)
        p2 = 1;

    fillRandomHoldNotes(ctx, draft, startTime, endTime, drawNoteCount(ctx.rng, p2, p3, p4));
}

/**
 * Emits staggered ("tiled") hold notes on distinct columns for slow multi-span sliders,
 * each starting one `segmentDuration` later and all releasing together at the slider end.
 */
function fillSliderTiledHolds(
    ctx: ManiaConverterContext,
    draft: PatternDraft,
    objX: number,
    convertType: number,
    startTime: number,
    segmentDuration: number,
    spanCount: number
): void {
    const columnRepeat = Math.min(spanCount, ctx.totalColumns);
    const endTime = startTime + segmentDuration * spanCount;
    let nextColumn = mapXToColumn(objX, ctx.totalColumns, true);

    if ((convertType & PatternFlag.ForceNotStack) !== 0 && ctx.prev.colCount < ctx.totalColumns) {
        nextColumn = findAvailableColumn(
            nextColumn,
            ctx.randomStart,
            ctx.totalColumns,
            ctx.prev.mask,
            ctx.rng,
            false
        );
    }

    let t = startTime;
    for (let i = 0; i < columnRepeat; i++) {
        nextColumn = findAvailableColumn(
            nextColumn,
            ctx.randomStart,
            ctx.totalColumns,
            draft.mask,
            ctx.rng,
            false
        );
        addSliderNote(draft, nextColumn, t, endTime);
        t += segmentDuration;
    }
}

/**
 * Emits one sustained hold note across the full slider accompanied by tap notes in other
 * columns on each span edge (skipping the head timestamp unless the slider head has an accent hitsound).
 */
function fillSliderHoldAndNormals(
    ctx: ManiaConverterContext,
    draft: PatternDraft,
    obj: SliderObject,
    convertType: number,
    startTime: number,
    endTime: number,
    segmentDuration: number,
    spanCount: number
): void {
    let holdColumn = mapXToColumn(obj.x, ctx.totalColumns, true);

    if ((convertType & PatternFlag.ForceNotStack) !== 0 && ctx.prev.colCount < ctx.totalColumns) {
        holdColumn = findAvailableColumn(
            holdColumn,
            ctx.randomStart,
            ctx.totalColumns,
            ctx.prev.mask,
            ctx.rng,
            false
        );
    }

    addSliderNote(draft, holdColumn, startTime, endTime);

    let nextColumn = nextIntRange(ctx.rng, ctx.randomStart, ctx.totalColumns);
    const convDiff = ctx.conversionDifficulty;

    let noteCount = 0;
    if (convDiff > 6.5)
        noteCount = drawNoteCount(ctx.rng, 0.63, 0);
    else if (convDiff > 4)
        noteCount = drawNoteCount(ctx.rng, ctx.totalColumns < 6 ? 0.12 : 0.45, 0);
    else if (convDiff > 2.5)
        noteCount = drawNoteCount(ctx.rng, ctx.totalColumns < 6 ? 0 : 0.24, 0);

    noteCount = Math.min(ctx.totalColumns - 1, noteCount);

    const headFlags = sliderNodeSoundFlags(obj, startTime, startTime, segmentDuration);
    const ignoreHead = (headFlags & (SoundFlag.Whistle | SoundFlag.Finish | SoundFlag.Clap)) === 0;
    const holdMask = 1 << holdColumn;

    let t = startTime;
    for (let i = 0; i <= spanCount; i++) {
        if (!(ignoreHead && t === startTime)) {
            let rowMask = 0;

            for (let j = 0; j < noteCount; j++) {
                nextColumn = findAvailableColumn(
                    nextColumn,
                    ctx.randomStart,
                    ctx.totalColumns,
                    holdMask | rowMask,
                    ctx.rng,
                    false
                );
                addSliderNote(draft, nextColumn, t, t);
                rowMask |= 1 << nextColumn;
            }
        }

        t += segmentDuration;
    }
}

/**
 * Samples a chord size (`1..6`) from a single legacy Xorshift float roll using osu!'s
 * cumulative upper-tail probability thresholds `p2..p6`.
 */
function drawNoteCount(
    rng: XorshiftState,
    p2: number,
    p3: number,
    p4 = 0,
    p5 = 0,
    p6 = 0
): number {
    const value = nextFloat(rng);
    if (value >= 1 - p6)
        return 6;
    if (value >= 1 - p5)
        return 5;
    if (value >= 1 - p4)
        return 4;
    if (value >= 1 - p3)
        return 3;

    return value >= 1 - p2 ? 2 : 1;
}

/**
 * Selects an unoccupied column in `[lowerBound, upperBound)` outside `forbiddenMask`.
 *
 * Returns `initialColumn` immediately if free; otherwise either steps linearly with wraparound
 * (`gathered = true`) or probes uniformly with `rng` until a free column is found.
 */
function findAvailableColumn(
    initialColumn: number,
    lowerBound: number,
    upperBound: number,
    forbiddenMask: number,
    rng: XorshiftState,
    gathered: boolean
): number {
    if ((forbiddenMask & (1 << initialColumn)) === 0)
        return initialColumn;

    let hasValid = false;
    for (let i = lowerBound; i < upperBound; i++) {
        if ((forbiddenMask & (1 << i)) === 0) {
            hasValid = true;
            break;
        }
    }

    if (!hasValid)
        throw new Error("There were not enough columns to complete conversion.");

    let col = initialColumn;
    do {
        if (gathered) {
            col++;
            if (col === upperBound)
                col = lowerBound;
        } else
            col = nextIntRange(rng, lowerBound, upperBound);
    } while ((forbiddenMask & (1 << col)) !== 0);

    return col;
}
