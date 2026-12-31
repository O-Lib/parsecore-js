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

import {clamp} from "../../core/math";
import {hasMod, ModFlag, type ResolvedMods} from "../../core/mods";
import {
    createXorshift,
    nextBit,
    nextFloat,
    nextInt31,
    nextIntRange,
    type XorshiftState
} from "../../core/prng";
import {
    CATCH_ALLOWED_RANGE,
    CATCH_PLAYFIELD_WIDTH,
    CatchNestedKind,
    type CatchRawStage,
    CatchTopKind
} from "./prepare";
import {CatchObjectKind, type CatchPreparedMap} from "./types";

// Fixed osu!catch legacy xorshift seed, base dash speed (1 osu!px/ms), and quarter-frame (60 FPS) tolerance.
const RNG_SEED = 1337;
const BASE_DASH_SPEED = 1;
const QUARTER_FRAME = Math.fround(Math.fround(1000 / 60) / 4);

/**
 * Runs osu!catch beatmap post-processing on a Stage-1 beatmap: advances the deterministic legacy
 * PRNG in exact osu! C# order to apply HardRock x-offsets, flattens and chronologically sorts
 * palpable objects (fruits and large droplets), and computes hyperdash flags and distance margins.
 *
 * @param stage - Stage-1 beatmap output from {@link prepareCatchStage}.
 * @param mods - Resolved mods (used to determine whether HardRock x-offsets are enabled).
 * @returns Processed SoA map ready for movement strain evaluation.
 */
export function processCatchStage(stage: CatchRawStage, mods: ResolvedMods): CatchPreparedMap {
    const hardRockOffsets = mods.difficultyAdjust?.hardRockOffsets ?? hasMod(mods, ModFlag.HR);
    const rng = createXorshift(RNG_SEED);

    const totalPalpable = stage.fruitCount + stage.dropletCount;
    const rawKind = new Uint8Array(totalPalpable);
    const rawStartTime = new Float64Array(totalPalpable);
    const rawEffectiveX = new Float32Array(totalPalpable);
    let write = 0;

    let lastPosition: number | undefined;
    let lastStartTime = 0;

    // 1. Walk top-level objects in original beatmap order to preserve exact osu! C# PRNG consumption
    //    and apply legacy HardRock horizontal offsets.
    for (let i = 0; i < stage.topCount; i++) {
        const k = stage.topKind[i];

        if (k === CatchTopKind.Fruit) {
            const origX = stage.topOriginalX[i];
            const st = stage.topStartTime[i];
            let xOffset = 0;

            if (hardRockOffsets) {
                if (lastPosition === undefined || lastPosition === 0) {
                    lastPosition = origX;
                    lastStartTime = st;
                } else {
                    const posDiff = Math.fround(origX - lastPosition);
                    const timeDiff = (st - lastStartTime) | 0;

                    if (timeDiff > 1000) {
                        // Gaps over 1s break offset chaining and establish a new anchor.
                        lastPosition = origX;
                        lastStartTime = st;
                    } else if (posDiff === 0) {
                        // Stacked fruits receive a deterministic random jitter capped at timeDiff/4 (and <= 20px).
                        const offsetPos = applyRandomOffset(origX, timeDiff / 4, rng);
                        xOffset = Math.fround(offsetPos - origX);
                    } else {
                        // Non-stacked fruits within distance < floor(timeDiff / 3) amplify their horizontal step.
                        let offsetPos = origX;
                        if (Math.abs(posDiff) < ((timeDiff / 3) | 0))
                            offsetPos = applyOffset(offsetPos, posDiff);

                        xOffset = Math.fround(offsetPos - origX);
                        lastPosition = offsetPos;
                        lastStartTime = st;
                    }
                }
            }

            rawKind[write] = CatchObjectKind.Fruit;
            rawStartTime[write] = st;
            rawEffectiveX[write] = clamp(Math.fround(origX + xOffset), 0, CATCH_PLAYFIELD_WIDTH);
            write++;
        } else if (k === CatchTopKind.BananaShower) {
            // Bananas are excluded from difficulty, but each banana consumes 4 PRNG draws in osu! C#
            // (x-position, rotation, scale, color) that affect subsequent HardRock fruit offsets.
            const bananas = stage.topNestedCount[i];
            for (let b = 0; b < bananas; b++) {
                nextFloat(rng);
                nextInt31(rng);
                nextInt31(rng);
                nextInt31(rng);
            }
        } else {
            // JuiceStream updates the HardRock anchor to its tail control-point x and drains PRNG
            // draws for each nested droplet/tiny droplet in emission order.
            lastPosition = Math.fround(stage.topOriginalX[i] + stage.topLastAnchorX[i]);
            lastStartTime = stage.topStartTime[i];

            const nStart = stage.topNestedStart[i];
            const nEnd = nStart + stage.topNestedCount[i];

            for (let j = nStart; j < nEnd; j++) {
                const nk = stage.nestedKind[j];
                if (nk === CatchNestedKind.TinyDroplet) {
                    nextIntRange(rng, -20, 20);
                } else if (nk === CatchNestedKind.Droplet) {
                    nextInt31(rng);
                    rawKind[write] = CatchObjectKind.Droplet;
                    rawStartTime[write] = stage.nestedStartTime[j];
                    rawEffectiveX[write] = clamp(stage.nestedOriginalX[j], 0, CATCH_PLAYFIELD_WIDTH);
                    write++;
                } else {
                    rawKind[write] = CatchObjectKind.Fruit;
                    rawStartTime[write] = stage.nestedStartTime[j];
                    rawEffectiveX[write] = clamp(stage.nestedOriginalX[j], 0, CATCH_PLAYFIELD_WIDTH);
                    write++;
                }
            }
        }
    }

    // 2. Sort palpable objects chronologically via an index permutation (overlapping streams can emit out of order).
    const order = new Int32Array(write);
    for (let i = 0; i < write; i++)
        order[i] = i;

    order.sort((a, b) => rawStartTime[a] - rawStartTime[b]);

    const kind = new Uint8Array(write);
    const startTime = new Float64Array(write);
    const effectiveX = new Float32Array(write);

    for (let i = 0; i < write; i++) {
        const src = order[i];
        kind[i] = rawKind[src];
        startTime[i] = rawStartTime[src];
        effectiveX[i] = rawEffectiveX[src];
    }

    // 3. Annotate each object with hyperdash state and remaining non-hyperdash margin.
    const hyperDash = new Uint8Array(write);
    const distanceToHyperDash = new Float32Array(write);

    computeHyperDash(
        write,
        startTime,
        effectiveX,
        stage.catchWidth,
        hyperDash,
        distanceToHyperDash
    );

    return {
        count: write,
        kind,
        startTime,
        effectiveX,
        hyperDash,
        distanceToHyperDash,
        halfCatcherWidth: stage.halfCatcherWidth,
        fruitCount: stage.fruitCount,
        dropletCount: stage.dropletCount,
        tinyDropletCount: stage.tinyDropletCount,
        maxCombo: write
    };
}

/**
 * Applies a legacy HardRock random horizontal jitter of up to `min(20, maxOffset)` osu!px,
 * flipping direction if the offset would push the fruit outside `[0, 512]`.
 *
 * @param position - Original x-coordinate in osu!px (float32).
 * @param maxOffset - Upper bound on random displacement in osu!px before the 20px cap.
 * @param rng - Legacy xorshift PRNG state (mutated in place).
 * @returns Offset x-coordinate in osu!px (float32).
 */
function applyRandomOffset(position: number, maxOffset: number, rng: XorshiftState): number {
    const right = nextBit(rng);
    const rand = Math.min(20, Math.fround(nextIntRange(rng, 0, Math.max(0, maxOffset))));

    if (right) {
        if (Math.fround(position + rand) <= CATCH_PLAYFIELD_WIDTH)
            return Math.fround(position + rand);

        return Math.fround(position - rand);
    }

    if (Math.fround(position - rand) >= 0)
        return Math.fround(position - rand);

    return Math.fround(position + rand);
}

/**
 * Shifts a fruit horizontally by `amount` osu!px if the resulting position stays strictly inside
 * `(0, 512)`; otherwise leaves `position` unchanged.
 */
function applyOffset(position: number, amount: number): number {
    if (amount > 0) {
        if (Math.fround(position + amount) < CATCH_PLAYFIELD_WIDTH)
            return Math.fround(position + amount);
    } else if (Math.fround(position + amount) > 0)
        return Math.fround(position + amount);

    return position;
}

/**
 * Computes hyperdash flags (`0 | 1`) and `distanceToHyperDash` (osu!px) for each consecutive pair
 * of palpable objects, matching osu! C# `CatchBeatmapProcessor.initHyperDash`.
 *
 * @param count - Total number of sorted palpable objects.
 * @param startTime - Chronological start times in ms.
 * @param effectiveX - Final horizontal positions in osu!px (`0..512`, float32).
 * @param catchWidth - Effective catchable plate width in osu!px (with `CATCH_ALLOWED_RANGE` applied).
 * @param hyperDash - Output buffer set to `1` when object `i` triggers a hyperdash to `i + 1`.
 * @param distanceToHyperDash - Output buffer storing remaining dash slack in osu!px (`0` on hyperdash).
 */
function computeHyperDash(
    count: number,
    startTime: Float64Array,
    effectiveX: Float32Array,
    catchWidth: number,
    hyperDash: Uint8Array,
    distanceToHyperDash: Float32Array
): void {
    // osu! C# computes hyperdash reach against the full unscaled half-catcher width (reversing the 0.8 factor).
    const halfCatcherWidth = Math.fround(catchWidth / 2) / CATCH_ALLOWED_RANGE;

    let lastDirection = 0;
    // Tracks remaining catcher-edge slack carried over across consecutive same-direction movements.
    let lastExcess = halfCatcherWidth;

    for (let i = 0; i < count - 1; i++) {
        const curX = effectiveX[i];
        const nextX = effectiveX[i + 1];
        const direction = nextX > curX ? 1 : -1;

        // Subtract a quarter of a 60Hz frame from the int32 time delta to match osu! C# hyperdash windowing.
        const timeToNext = Math.fround(((startTime[i + 1] | 0) - (startTime[i] | 0)) - QUARTER_FRAME);
        const distToNext =
            Math.abs(Math.fround(nextX - curX)) -
            (lastDirection === direction ? lastExcess : halfCatcherWidth);

        const distToHyper = Math.fround(timeToNext * BASE_DASH_SPEED - distToNext);

        if (distToHyper < 0) {
            hyperDash[i] = 1;
            distanceToHyperDash[i] = 0;
            // Hyperdash auto-centers on the target fruit, restoring full half-catcher slack.
            lastExcess = halfCatcherWidth;
        } else {
            hyperDash[i] = 0;
            distanceToHyperDash[i] = distToHyper;
            lastExcess = clamp(distToHyper, 0, halfCatcherWidth);
        }

        lastDirection = direction;
    }
}