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

import {getSliderCurve, type Point2D, sampleCurve} from "../../core/curve/slider-curve";
import {assertNestedLimit, MilestoneKind, visitSliderMilestones} from "../../core/curve/slider-events";
import {clamp} from "../../core/math";
import {applyDifficultyMods, type ResolvedMods} from "../../core/mods";
import {adjustedBeatLength, circleSizeScale, mapRange} from "../../core/scaling";
import {beatLengthAt, sliderVelocityAt} from "../../core/search";
import type {BeatmapData} from "../../core/types";
import {OSU_PREEMPT_MAX, OSU_PREEMPT_MID, OSU_PREEMPT_MIN} from "../../core/windows";

// Base osu! slider scoring distance (osu!px per beat at 1.0x SV) and catcher plate geometry constants.
const BASE_SCORING_DISTANCE = 100;
/** Horizontal playfield width in osu!px (`0..512`). */
export const CATCH_PLAYFIELD_WIDTH = 512;
/** Fraction of the visual catcher plate width that can actually catch fruit (`80%`, float32). */
export const CATCH_ALLOWED_RANGE = Math.fround(0.8);
/** Base catcher plate width in osu!px before circle-size scaling (float32). */
const CATCH_BASE_SIZE = Math.fround(106.75);

/** Top-level hit-object types produced when converting a beatmap into osu!catch. */
export const CatchTopKind = {
    Fruit: 0,
    JuiceStream: 1,
    BananaShower: 2
} as const;
export type CatchTopKind = (typeof CatchTopKind)[keyof typeof CatchTopKind];

/** Nested hit-object types generated inside a converted `JuiceStream`. */
export const CatchNestedKind = {
    Fruit: 0,
    Droplet: 1,
    TinyDroplet: 2
} as const;
export type CatchNestedKind = (typeof CatchNestedKind)[keyof typeof CatchNestedKind];

/**
 * Intermediate Stage-1 osu!catch beatmap representation stored in Structure-of-Arrays (SoA)
 * TypedArrays before legacy PRNG offset placement and hyperdash evaluation.
 */
export interface CatchRawStage {
    readonly topCount: number;
    readonly topKind: Uint8Array;
    readonly topStartTime: Float64Array;
    readonly topOriginalX: Float32Array;
    readonly topLastAnchorX: Float32Array;
    readonly topNestedStart: Int32Array;
    readonly topNestedCount: Int32Array;

    readonly nestedCount: number;
    readonly nestedKind: Uint8Array;
    readonly nestedStartTime: Float64Array;
    readonly nestedOriginalX: Float32Array;

    readonly fruitCount: number;
    readonly dropletCount: number;
    readonly tinyDropletCount: number;

    readonly catchWidth: number;
    readonly halfCatcherWidth: number;
    readonly approachRate: number;
}

/**
 * Converts a parsed beatmap into Stage-1 osu!catch objects (fruits, juice streams with nested
 * droplets, and banana showers) and computes catcher plate geometry and effective approach rate.
 *
 * @param beatmap - Parsed beatmap data (native catch or osu!standard to convert).
 * @param mods - Resolved difficulty and clock-rate mods.
 * @returns Intermediate SoA stage ready for {@link processCatchStage}.
 */
export function prepareCatchStage(beatmap: BeatmapData, mods: ResolvedMods): CatchRawStage {
    const eff = applyDifficultyMods(beatmap.difficulty, mods);
    const timing = beatmap.timing;
    // Beatmap formats prior to v8 omit SV normalization in slider tick distance calculation.
    const isPreV8 = beatmap.formatVersion < 8;
    const raw = beatmap.objects;
    const n = raw.length;

    const topKind = new Uint8Array(n);
    const topStartTime = new Float64Array(n);
    const topOriginalX = new Float32Array(n);
    const topLastAnchorX = new Float32Array(n);
    const topNestedStart = new Int32Array(n);
    const topNestedCount = new Int32Array(n);

    const nKindTmp: number[] = [];
    const nTimeTmp: number[] = [];
    const nXTmp: number[] = [];
    const tmpPt: Point2D = {x: 0, y: 0};

    let fruitCount = 0;
    let dropletCount = 0;
    let tinyDropletCount = 0;

    // 1. Convert raw beatmap objects into catch top-level items and nested stream milestones.
    for (let i = 0; i < n; i++) {
        const obj = raw[i];
        const origX = Math.fround(obj.x);
        topStartTime[i] = obj.startTime;
        topOriginalX[i] = origX;

        if (obj.kind === "slider") {
            topKind[i] = CatchTopKind.JuiceStream;
            const anchors = obj.anchors;
            // Recorded for HardRock offset chaining: streams anchor subsequent fruit offsets to their last control point.
            topLastAnchorX[i] = anchors.length > 0 ? Math.fround(anchors[anchors.length - 1].x) : 0;

            const curve = getSliderCurve(obj, false);
            const sv = clamp(obj.sliderVelocity, 0.1, 10);
            const beatLen = beatLengthAt(timing, obj.startTime);
            const velocity =
                (BASE_SCORING_DISTANCE * eff.sliderMultiplier) /
                adjustedBeatLength(sv, beatLen, "catch");

            const tickDistMult = isPreV8
                ? 1 / clamp(sliderVelocityAt(timing, obj.startTime), 0.1, 10)
                : 1;

            const tickDistance = ((velocity * beatLen) / eff.sliderTickRate) * tickDistMult;

            const spans = obj.repeats + 1;
            const duration = (spans * curve.distance) / velocity;
            const spanDuration = duration / spans;
            const effX = clamp(origX, 0, CATCH_PLAYFIELD_WIDTH);

            const nestedStart = nKindTmp.length;
            let hasLastEvent = false;
            let lastEventTime = 0;

            // Emit head/repeat/tail as Fruits, slider ticks as Droplets, and gaps > 80ms as TinyDroplets.
            visitSliderMilestones(
                obj.startTime,
                spanDuration,
                velocity,
                tickDistance,
                curve.distance,
                spans,
                (mKind, _span, _spanStart, time, progress) => {
                    assertNestedLimit(nKindTmp.length);

                    if (hasLastEvent) {
                        // osu! C# truncates timestamps to int32 before checking the 80ms tiny-droplet gap threshold.
                        const sinceLastTick = (time | 0) - (lastEventTime | 0);
                        if (sinceLastTick > 80) {
                            let timeBetweenTiny = sinceLastTick;
                            while (timeBetweenTiny > 100) {
                                timeBetweenTiny /= 2;
                            }

                            assertNestedLimit(nKindTmp.length + sinceLastTick / timeBetweenTiny);
                            for (let t = timeBetweenTiny; t < sinceLastTick; t += timeBetweenTiny) {
                                nKindTmp.push(CatchNestedKind.TinyDroplet);
                                nTimeTmp.push(t + lastEventTime);
                                nXTmp.push(0);
                                tinyDropletCount++;
                            }
                        }
                    }

                    hasLastEvent = true;
                    lastEventTime = time;

                    if (mKind === MilestoneKind.Tick) {
                        sampleCurve(curve, progress, tmpPt);
                        nKindTmp.push(CatchNestedKind.Droplet);
                        nTimeTmp.push(time);
                        nXTmp.push(Math.fround(effX + tmpPt.x));
                        dropletCount++;
                    } else if (
                        mKind === MilestoneKind.Head ||
                        mKind === MilestoneKind.Repeat ||
                        mKind === MilestoneKind.Tail
                    ) {
                        sampleCurve(curve, progress, tmpPt);
                        nKindTmp.push(CatchNestedKind.Fruit);
                        nTimeTmp.push(time);
                        nXTmp.push(Math.fround(effX + tmpPt.x));
                        fruitCount++;
                    }
                }
            );

            topNestedStart[i] = nestedStart;
            topNestedCount[i] = nKindTmp.length - nestedStart;
        } else if (obj.kind === "spinner" || obj.kind === "hold") {
            topKind[i] = CatchTopKind.BananaShower;
            const startInt = obj.startTime | 0;
            const endInt = obj.endTime | 0;
            // Count bananas using float32 spacing/accumulation to match osu! C# RNG consumption count.
            let spacing = Math.fround(obj.endTime - obj.startTime);

            while (spacing > 100) {
                spacing /= 2;
            }

            let bananas = 0;
            if (spacing > 0) {
                const span = endInt - startInt;
                if (span > 0)
                    assertNestedLimit(nKindTmp.length + span / spacing);
                for (let t = Math.fround(startInt); t <= endInt;) {
                    bananas++;
                    assertNestedLimit(nKindTmp.length + bananas);

                    // Past 2^30 ms the spacing is smaller than a float32 step, so the time would stand still.
                    const next = Math.fround(t + spacing);
                    if (next === t)
                        break;
                    t = next;
                }
            }

            topNestedStart[i] = 0;
            topNestedCount[i] = bananas;
        } else {
            topKind[i] = CatchTopKind.Fruit;
            topNestedStart[i] = 0;
            topNestedCount[i] = 0;
            fruitCount++;
        }
    }

    // 2. Pack dynamic nested milestone lists into compact TypedArray SoA buffers.
    const nestedCount = nKindTmp.length;
    const nestedKind = new Uint8Array(nestedCount);
    const nestedStartTime = new Float64Array(nestedCount);
    const nestedOriginalX = new Float32Array(nestedCount);

    for (let i = 0; i < nestedCount; i++) {
        nestedKind[i] = nKindTmp[i];
        nestedStartTime[i] = nTimeTmp[i];
        nestedOriginalX[i] = nXTmp[i];
    }

    // 3. Compute catcher width (with CS > 5.5 penalty in float32) and clock-rate-adjusted AR.
    const catchWidth = computeCatchWidth(eff.cs);
    let halfCatcherWidth = Math.fround(catchWidth * Math.fround(0.5));
    halfCatcherWidth = Math.fround(
        halfCatcherWidth *
        Math.fround(
            1 - Math.fround(Math.max(0, Math.fround(eff.cs - Math.fround(5.5))) * Math.fround(0.0625))
        )
    );

    const preempt = mapRange(eff.ar, OSU_PREEMPT_MAX, OSU_PREEMPT_MID, OSU_PREEMPT_MIN) / mods.clockRate;
    const approachRate =
        preempt > 1200 ? -(preempt - 1800) / 120 : -(preempt - 1200) / 150 + 5;

    return {
        topCount: n,
        topKind,
        topStartTime,
        topOriginalX,
        topLastAnchorX,
        topNestedStart,
        topNestedCount,
        nestedCount,
        nestedKind,
        nestedStartTime,
        nestedOriginalX,
        fruitCount,
        dropletCount,
        tinyDropletCount,
        catchWidth,
        halfCatcherWidth,
        approachRate
    };
}

/**
 * Computes the effective catchable width of the catcher plate in osu!px for a given circle size,
 * using float32 arithmetic to match osu! C# `Catcher.CalculateCatchWidth`.
 *
 * @param cs - Effective circle size after mods.
 * @returns Catchable plate width in osu!px.
 */
function computeCatchWidth(cs: number): number {
    const scaleX = Math.fround(circleSizeScale(cs, false) * 2);
    return Math.fround(Math.fround(CATCH_BASE_SIZE * Math.abs(scaleX)) * CATCH_ALLOWED_RANGE);
}
