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

import {type Point2D, sampleCurve} from "../../core/curve/slider-curve";
import {MilestoneKind, TAIL_LENIENCY, visitSliderMilestones} from "../../core/curve/slider-events";
import {clamp, length, pow, unlerp} from "../../core/math";
import {OSU_PREEMPT_MIN} from "../../core/windows";
import {STACK_OFFSET_STEP} from "./stacking";
import {OsuObjectKind, type OsuPreparedMap} from "./types";

/** Normalized hit circle radius used across all osu!standard difficulty evaluators. */
export const NORMALISED_RADIUS = 50;
/** Normalized hit circle diameter (`2 * NORMALISED_RADIUS`). */
export const NORMALISED_DIAMETER = NORMALISED_RADIUS * 2;
/** Lower clamp in milliseconds for strain delta times to prevent division spikes on near-simultaneous notes. */
export const MIN_DELTA_TIME = 25;

/** Full slider follow-circle radius in normalized coordinates (`2.4 * NORMALISED_RADIUS`, float32). */
const MAX_SLIDER_RADIUS = Math.fround(NORMALISED_RADIUS * Math.fround(2.4));
/** Assumed comfortable slider tracking radius in normalized coordinates (`1.8 * NORMALISED_RADIUS`, float32). */
const ASSUMED_SLIDER_RADIUS = Math.fround(NORMALISED_RADIUS * Math.fround(1.8));
/** Difference between maximum and assumed slider follow-circle radii in float32. */
const SLIDER_RADIUS_DIFF = Math.fround(MAX_SLIDER_RADIUS - ASSUMED_SLIDER_RADIUS);
/** Fraction of preempt time spent fading in for circles under the Hidden (`HD`) mod. */
const HD_FADE_IN_MULTIPLIER = 0.4;
/** Fraction of preempt time spent fading out under the Hidden (`HD`) mod. */
const HD_FADE_OUT_MULTIPLIER = 0.3;

/**
 * SoA series of difficulty objects (indexed from map object `1` to `count - 1`).
 *
 * Each entry `i` represents the transition into hit object `i + 1`, storing clock-rate-adjusted
 * timings (ms), normalized jump/travel distances, lazy slider endpoints (osu!px, float32), and
 * interior / vector angles (radians, `NaN` when undefined).
 */
export interface OsuDifficultySeries {
    readonly count: number;
    readonly clockRate: number;
    readonly hitWindowGreat: number;
    readonly preempt: number;
    readonly overallDifficulty: number;
    readonly smallCircleBonus: number;

    readonly mapIndex: Int32Array;
    readonly kind: Uint8Array;
    readonly lastKind: Uint8Array;

    readonly startTime: Float64Array;
    readonly endTime: Float64Array;
    readonly deltaTime: Float64Array;
    readonly adjustedDeltaTime: Float64Array;
    readonly lastObjectEndDeltaTime: Float64Array;

    readonly rawStartTime: Float64Array;
    readonly stackedX: Float32Array;
    readonly stackedY: Float32Array;

    readonly jumpDistance: Float32Array;
    readonly lazyJumpDistance: Float32Array;
    readonly minimumJumpDistance: Float64Array;
    readonly minimumJumpTime: Float64Array;
    readonly travelDistance: Float64Array;
    readonly travelTime: Float64Array;
    readonly lazyTravelDistance: Float64Array;
    readonly lazyTravelTime: Float64Array;
    readonly lazyEndX: Float32Array;
    readonly lazyEndY: Float32Array;
    readonly hasLazyEnd: Uint8Array;

    readonly angle: Float64Array;
    readonly normalisedVectorAngle: Float64Array;
}

// Reusable module-level scratch buffers for slider milestone collection inside computeLazySlider.
let nestedCap = 64;
let nestedX = new Float32Array(nestedCap);
let nestedY = new Float32Array(nestedCap);
let nestedTime = new Float64Array(nestedCap);
let nestedKind = new Uint8Array(nestedCap);

/**
 * Ensures the shared slider-milestone scratch buffers can hold at least `min` entries,
 * doubling capacity when growth is needed.
 */
function ensureNestedCapacity(min: number): void {
    if (nestedCap >= min)
        return;

    let next = nestedCap;
    while (next < min) {
        next <<= 1;
    }

    const nx = new Float32Array(next);
    const ny = new Float32Array(next);
    const nt = new Float64Array(next);
    const nk = new Uint8Array(next);

    nx.set(nestedX);
    ny.set(nestedY);
    nt.set(nestedTime);
    nk.set(nestedKind);

    nestedX = nx;
    nestedY = ny;
    nestedTime = nt;
    nestedKind = nk;
    nestedCap = next;
}

/**
 * Builds the SoA {@link OsuDifficultySeries} from a prepared beatmap for a given clock rate.
 *
 * Computes clock-rate-scaled timings, lazy slider cursor paths, normalized jump/minimum-jump
 * distances, and three-point interior/vector angles matching osu!lazer's `OsuDifficultyHitObject`.
 *
 * @param map - Prepared osu!standard beatmap with stacked positions and baked slider curves.
 * @param clockRate - Effective playback speed multiplier (e.g., `1.5` for DT).
 * @returns Difficulty series of length `Math.max(0, map.count - 1)`.
 */
export function buildOsuDifficultySeries(map: OsuPreparedMap, clockRate: number): OsuDifficultySeries {
    // 1. Derive clock-scaled windows, OD, small-circle bonus, and allocate SoA arrays.
    const count = Math.max(0, map.count - 1);
    const hitWindowGreat = map.greatWindowFull / clockRate;
    const preempt = map.timePreempt / clockRate;
    const overallDifficulty = (79.5 - hitWindowGreat / 2) / 6;
    const smallCircleBonus = Math.max(1, 1 + (30 - map.radius) / 70);

    const mapIndex = new Int32Array(count);
    const kind = new Uint8Array(count);
    const lastKind = new Uint8Array(count);
    const startTime = new Float64Array(count);
    const endTime = new Float64Array(count);
    const deltaTime = new Float64Array(count);
    const adjustedDeltaTime = new Float64Array(count);
    const lastObjectEndDeltaTime = new Float64Array(count);
    const rawStartTime = new Float64Array(count);
    const stackedX = new Float32Array(count);
    const stackedY = new Float32Array(count);

    const jumpDistance = new Float32Array(count);
    const lazyJumpDistance = new Float32Array(count);
    const minimumJumpDistance = new Float64Array(count);
    const minimumJumpTime = new Float64Array(count);
    const travelDistance = new Float64Array(count);
    const travelTime = new Float64Array(count);
    const lazyTravelDistance = new Float64Array(count);
    const lazyTravelTime = new Float64Array(count);
    const lazyEndX = new Float32Array(count);
    const lazyEndY = new Float32Array(count);
    const hasLazyEnd = new Uint8Array(count);
    const secondLastX = new Float32Array(count);
    const secondLastY = new Float32Array(count);

    const angle = new Float64Array(count);
    const normalisedVectorAngle = new Float64Array(count);
    angle.fill(Number.NaN);
    normalisedVectorAngle.fill(Number.NaN);

    const scalingFactor = NORMALISED_RADIUS / map.radius;
    const scalingFactorF32 = Math.fround(scalingFactor);
    const tmpPt: Point2D = {x: 0, y: 0};

    // 2. Process each consecutive object transition (prevIdx -> currIdx).
    for (let i = 0; i < count; i++) {
        const currIdx = i + 1;
        const prevIdx = i;

        mapIndex[i] = currIdx;
        const currKind = map.kind[currIdx];
        const prevKind = map.kind[prevIdx];
        kind[i] = currKind;
        lastKind[i] = prevKind;

        const rawStart = map.startTime[currIdx];
        const prevRawStart = map.startTime[prevIdx];
        rawStartTime[i] = rawStart;

        const st = rawStart / clockRate;
        const et = map.endTime[currIdx] / clockRate;
        const dt = (rawStart - prevRawStart) / clockRate;
        const adjDt = Math.max(dt, MIN_DELTA_TIME);

        startTime[i] = st;
        endTime[i] = et;
        deltaTime[i] = dt;
        adjustedDeltaTime[i] = adjDt;
        lastObjectEndDeltaTime[i] = i > 0 ? Math.max(st - endTime[i - 1], MIN_DELTA_TIME) : adjDt;

        const currX = map.stackedX[currIdx];
        const currY = map.stackedY[currIdx];
        stackedX[i] = currX;
        stackedY[i] = currY;

        // 2a. Compute lazy slider travel kinematics for slider objects.
        if (currKind === OsuObjectKind.Slider) {
            computeLazySlider(
                map, currIdx, i, scalingFactor, tmpPt,
                lazyEndX, lazyEndY, hasLazyEnd, lazyTravelDistance, lazyTravelTime,
                secondLastX, secondLastY
            );

            travelDistance[i] = lazyTravelDistance[i] * Math.max(1, pow(map.repeats[currIdx], 0.3));
            travelTime[i] = Math.max(lazyTravelTime[i] / clockRate, MIN_DELTA_TIME);
        }

        minimumJumpTime[i] = adjDt;

        if (currKind === OsuObjectKind.Spinner || prevKind === OsuObjectKind.Spinner)
            continue;

        // 2b. Compute raw, lazy, and minimum jump distances (float32 matching C# Vector2).
        const prevX = map.stackedX[prevIdx];
        const prevY = map.stackedY[prevIdx];

        let lastCursorX = i > 0 && hasLazyEnd[i - 1] !== 0 ? lazyEndX[i - 1] : prevX;
        let lastCursorY = i > 0 && hasLazyEnd[i - 1] !== 0 ? lazyEndY[i - 1] : prevY;

        const jDx = Math.fround(prevX - currX);
        const jDy = Math.fround(prevY - currY);
        jumpDistance[i] = Math.fround(length(jDx, jDy) * scalingFactorF32);

        const ljDx = Math.fround(currX - lastCursorX);
        const ljDy = Math.fround(currY - lastCursorY);
        const ljDist = Math.fround(length(ljDx, ljDy) * scalingFactorF32);
        lazyJumpDistance[i] = ljDist;
        minimumJumpDistance[i] = ljDist;

        // If the previous object was a slider, players can exit from anywhere inside its follow circle;
        // take the shorter jump from either the lazy end or the true stacked tail.
        if (prevKind === OsuObjectKind.Slider && i > 0) {
            const lastTravelTime = Math.max(lazyTravelTime[i - 1] / clockRate, MIN_DELTA_TIME);
            minimumJumpTime[i] = Math.max(adjDt - lastTravelTime, MIN_DELTA_TIME);

            const tailX = map.stackedEndX[prevIdx];
            const tailY = map.stackedEndY[prevIdx];
            const tDx = Math.fround(tailX - currX);
            const tDy = Math.fround(tailY - currY);
            const tailJumpDist = Math.fround(length(tDx, tDy) * scalingFactorF32);

            minimumJumpDistance[i] = Math.max(
                0,
                Math.min(ljDist - SLIDER_RADIUS_DIFF, Math.fround(tailJumpDist - MAX_SLIDER_RADIUS))
            );
        }

        // 2c. Compute three-point interior angle (taking the sharper of base vs slider-exit angle)
        //     and first-quadrant movement vector angle.
        if (i >= 2 && kind[i - 2] !== OsuObjectKind.Spinner) {
            const lastIsMovingSlider = kind[i - 1] === OsuObjectKind.Slider && travelDistance[i - 1] > 0;

            if (lastIsMovingSlider) {
                lastCursorX = stackedX[i - 1];
                lastCursorY = stackedY[i - 1];
            }

            const llX = hasLazyEnd[i - 2] !== 0 ? lazyEndX[i - 2] : stackedX[i - 2];
            const llY = hasLazyEnd[i - 2] !== 0 ? lazyEndY[i - 2] : stackedY[i - 2];
            const baseAngle = interiorAngle(currX, currY, lastCursorX, lastCursorY, llX, llY);

            const exitCursorX = hasLazyEnd[i - 1] !== 0 ? lazyEndX[i - 1] : stackedX[i - 1];
            const exitCursorY = hasLazyEnd[i - 1] !== 0 ? lazyEndY[i - 1] : stackedY[i - 1];
            const refX = lastIsMovingSlider ? secondLastX[i - 1] : llX;
            const refY = lastIsMovingSlider ? secondLastY[i - 1] : llY;
            const sliderAngle = interiorAngle(currX, currY, exitCursorX, exitCursorY, refX, refY);

            const vx = Math.fround(currX - lastCursorX);
            const vy = Math.fround(currY - lastCursorY);
            normalisedVectorAngle[i] = Math.atan2(Math.abs(vy), Math.abs(vx));
            angle[i] = Math.min(baseAngle, sliderAngle);
        }
    }

    return {
        count,
        clockRate,
        hitWindowGreat,
        preempt,
        overallDifficulty,
        smallCircleBonus,
        mapIndex,
        kind,
        lastKind,
        startTime,
        endTime,
        deltaTime,
        adjustedDeltaTime,
        lastObjectEndDeltaTime,
        rawStartTime,
        stackedX,
        stackedY,
        jumpDistance,
        lazyJumpDistance,
        minimumJumpDistance,
        minimumJumpTime,
        travelDistance,
        travelTime,
        lazyTravelDistance,
        lazyTravelTime,
        lazyEndX,
        lazyEndY,
        hasLazyEnd,
        angle,
        normalisedVectorAngle,
    };
}

/**
 * Evaluates a hit object's visual opacity (`0..1`) at an unscaled beatmap timestamp.
 *
 * Accounts for normal fade-in as well as the Hidden (`HD`) fade-out curve (where sliders use
 * the standard `timeFadeIn` before fading out while circles use `0.4 * preempt`).
 *
 * @param series - Difficulty series containing raw start times and object kinds.
 * @param map - Prepared beatmap providing unscaled `timePreempt` and `timeFadeIn` (ms).
 * @param index - Difficulty series index of the target object.
 * @param time - Unscaled beatmap timestamp in ms at which to sample opacity.
 * @param hidden - Whether the Hidden (`HD`) mod fade-out curve applies.
 * @returns Visual opacity in `[0, 1]` (`0` once `time` passes the object's start time).
 */
export function osuOpacityAt(
    series: OsuDifficultySeries, map: OsuPreparedMap, index: number, time: number, hidden: boolean
): number {
    const objStart = series.rawStartTime[index];
    if (time > objStart)
        return 0;

    const preempt = map.timePreempt;
    const fadeInStart = objStart - preempt;
    const fadeInDuration = 400 * Math.min(1, preempt / OSU_PREEMPT_MIN);

    if (hidden) {
        const objFadeIn = series.kind[index] === OsuObjectKind.Slider
            ? map.timeFadeIn
            : preempt * HD_FADE_IN_MULTIPLIER;

        const fadeOutStart = fadeInStart + objFadeIn;
        const fadeOutDuration = preempt * HD_FADE_OUT_MULTIPLIER;

        return Math.min(
            clamp((time - fadeInStart) / fadeInDuration, 0, 1),
            1 - clamp((time - fadeOutStart) / fadeOutDuration, 0, 1)
        );
    }

    return clamp((time - fadeInStart) / fadeInDuration, 0, 1);
}

/**
 * Estimates how easily two consecutive notes can be double-tapped simultaneously (`0..1`).
 *
 * Higher values indicate a tight jump/overlap and short delta relative to `hitWindowGreat` where
 * a player can mash both keys at once instead of alternating cleanly.
 *
 * @param series - Difficulty series.
 * @param index - Index of the current note.
 * @param nextIndex - Index of the subsequent note to compare timing against (defaults to `index + 1`).
 * @returns Feasibility score in `[0, 1]` (`0` at the end of the map).
 */
export function doubleTapFeasibility(series: OsuDifficultySeries, index: number, nextIndex = index + 1): number {
    if (nextIndex >= series.count)
        return 0;

    const currDt = Math.max(1, series.deltaTime[index]);
    const nextDt = Math.max(1, series.deltaTime[nextIndex]);
    const diff = Math.abs(nextDt - currDt);

    const speedRatio = currDt / Math.max(currDt, diff);
    const windowRatio = pow(Math.min(1, currDt / series.hitWindowGreat), 5);
    const distFactor = pow(
        unlerp(series.lazyJumpDistance[index], NORMALISED_DIAMETER, NORMALISED_RADIUS), 2
    );

    return 1 - pow(speedRatio, distFactor * (1 - windowRatio));
}

/**
 * Simulates the minimal ("lazy") cursor path required to track a slider's ticks, repeats, and tail.
 *
 * Keeps the cursor stationary whenever the next milestone falls within `ASSUMED_SLIDER_RADIUS`
 * (or `NORMALISED_RADIUS` for repeat reversals), advancing only the excess distance so that
 * `lazyEndX/Y`, `lazyTravelDistance`, `lazyTravelTime`, and `secondLastX/Y` match osu!lazer.
 */
function computeLazySlider(
    map: OsuPreparedMap,
    mapIdx: number,
    diffIdx: number,
    scalingFactor: number,
    tmp: Point2D,
    lazyEndX: Float32Array,
    lazyEndY: Float32Array,
    hasLazyEnd: Uint8Array,
    lazyTravelDistance: Float64Array,
    lazyTravelTime: Float64Array,
    secondLastX: Float32Array,
    secondLastY: Float32Array
): void {
    const curve = map.curves[mapIdx];
    const headX = map.stackedX[mapIdx];
    const headY = map.stackedY[mapIdx];

    if (curve === undefined) {
        lazyEndX[diffIdx] = headX;
        lazyEndY[diffIdx] = headY;
        hasLazyEnd[diffIdx] = 1;
        secondLastX[diffIdx] = headX;
        secondLastY[diffIdx] = headY;
        return;
    }

    const start = map.startTime[mapIdx];
    const end = map.endTime[mapIdx];
    const duration = end - start;
    const spanDur = map.spanDuration[mapIdx];
    const spans = map.repeats[mapIdx] + 1;
    const rawX = map.x[mapIdx];
    const rawY = map.y[mapIdx];
    const stackH = map.stackHeight[mapIdx];
    const stackOffset = stackH === 0 ? 0 : Math.fround(Math.fround(stackH * map.scale) * STACK_OFFSET_STEP);

    // 1. Collect all nested milestones (head, ticks, repeats, tail), skipping LegacyLastTick.
    // Tracking ends at max(end - 36ms leniency, midpoint), unless a real tick occurs later.
    let trackingEndTime = Math.max(start + duration + TAIL_LENIENCY, start + duration / 2);
    let nCount = 0;
    let lastRealTickIdx = -1;

    visitSliderMilestones(
        start,
        spanDur,
        map.velocity[mapIdx],
        map.tickDistance[mapIdx],
        curve.distance,
        spans,
        (mKind, _span, _spanStart, time, progress) => {
            if (mKind === MilestoneKind.LegacyLastTick)
                return;
            if (nCount >= nestedCap)
                ensureNestedCapacity(nCount + 1);
            if (mKind === MilestoneKind.Head) {
                nestedX[nCount] = headX;
                nestedY[nCount] = headY;
            } else if (mKind === MilestoneKind.Tail) {
                nestedX[nCount] = map.stackedEndX[mapIdx];
                nestedY[nCount] = map.stackedEndY[mapIdx];
            } else {
                sampleCurve(curve, progress, tmp);
                const ux = Math.fround(rawX + tmp.x);
                const uy = Math.fround(rawY + tmp.y);

                nestedX[nCount] = stackH === 0 ? ux : Math.fround(ux + stackOffset);
                nestedY[nCount] = stackH === 0 ? uy : Math.fround(uy + stackOffset);
            }

            nestedTime[nCount] = time;
            nestedKind[nCount] = mKind;

            if (mKind === MilestoneKind.Tick)
                lastRealTickIdx = nCount;

            nCount++;
        }
    );

    // Record the penultimate milestone before any tail reordering for exit-angle calculation.
    if (nCount >= 2) {
        secondLastX[diffIdx] = nestedX[nCount - 2];
        secondLastY[diffIdx] = nestedY[nCount - 2];
    } else {
        secondLastX[diffIdx] = headX;
        secondLastY[diffIdx] = headY;
    }

    // 2. If the last real tick occurs after the lenient tracking end time, extend tracking to it
    //    and rotate that tick to the end of the nested milestone list (matching osu! C#).
    if (lastRealTickIdx !== -1 && nestedTime[lastRealTickIdx] > trackingEndTime) {
        trackingEndTime = nestedTime[lastRealTickIdx];

        const tx = nestedX[lastRealTickIdx];
        const ty = nestedY[lastRealTickIdx];
        const tt = nestedTime[lastRealTickIdx];
        const tk = nestedKind[lastRealTickIdx];

        for (let k = lastRealTickIdx; k < nCount - 1; k++) {
            nestedX[k] = nestedX[k + 1];
            nestedY[k] = nestedY[k + 1];
            nestedTime[k] = nestedTime[k + 1];
            nestedKind[k] = nestedKind[k + 1];
        }

        nestedX[nCount - 1] = tx;
        nestedY[nCount - 1] = ty;
        nestedTime[nCount - 1] = tt;
        nestedKind[nCount - 1] = tk;
    }

    const travelT = trackingEndTime - start;
    lazyTravelTime[diffIdx] = travelT;

    // Sample the slider ball's curve position at trackingEndTime (folding odd spans backwards).
    let endTimeMin = travelT / spanDur;
    if (endTimeMin % 2 >= 1)
        endTimeMin = 1 - (endTimeMin % 1);
    else
        endTimeMin %= 1;

    sampleCurve(curve, endTimeMin, tmp);
    let endPosX = Math.fround(headX + tmp.x);
    let endPosY = Math.fround(headY + tmp.y);

    // 3. Walk milestones greedily, moving the cursor only by the excess beyond the required radius.
    let currX = headX;
    let currY = headY;
    let totalTravel = 0;

    for (let i = 1; i < nCount; i++) {
        let movX = Math.fround(nestedX[i] - currX);
        let movY = Math.fround(nestedY[i] - currY);
        let movLength = length(movX, movY);
        let required = ASSUMED_SLIDER_RADIUS;

        const isLast = i === nCount - 1;
        if (isLast) {
            // For the final milestone, allow aiming at the earlier tracking-end position if closer.
            const lazyMovX = Math.fround(endPosX - currX);
            const lazyMovY = Math.fround(endPosY - currY);
            const lazyMovLength = length(lazyMovX, lazyMovY);

            if (lazyMovLength < movLength) {
                movX = lazyMovX;
                movY = lazyMovY;
                movLength = lazyMovLength;
            }
        } else if (nestedKind[i] === MilestoneKind.Repeat)
            // Repeat reversals require tighter centering (`NORMALISED_RADIUS`) than regular ticks.
            required = NORMALISED_RADIUS;

        movLength = scalingFactor * movLength;

        if (movLength > required) {
            const ratio = (movLength - required) / movLength;
            const ratioF32 = Math.fround(ratio);

            currX = Math.fround(currX + Math.fround(movX * ratioF32));
            currY = Math.fround(currY + Math.fround(movY * ratioF32));
            movLength *= ratio;
            totalTravel += movLength;
        }

        if (isLast) {
            endPosX = currX;
            endPosY = currY;
        }
    }

    lazyEndX[diffIdx] = endPosX;
    lazyEndY[diffIdx] = endPosY;
    hasLazyEnd[diffIdx] = 1;
    lazyTravelDistance[diffIdx] = totalTravel;
}

/**
 * Computes the unsigned interior angle in radians (`0..π`) at vertex `(lastX, lastY)`
 * formed by segments to `(lastLastX, lastLastY)` and `(currX, currY)` using float32 arithmetic
 * to match osu! C# `Vector2` dot/determinant precision.
 */
function interiorAngle(
    currX: number, currY: number,
    lastX: number, lastY: number,
    lastLastX: number, lastLastY: number
): number {
    const v1x = Math.fround(lastLastX - lastX);
    const v1y = Math.fround(lastLastY - lastY);
    const v2x = Math.fround(currX - lastX);
    const v2y = Math.fround(currY - lastY);

    const dot = Math.fround(Math.fround(v1x * v2x) + Math.fround(v1y * v2y));
    const det = Math.fround(Math.fround(v1x * v2y) - Math.fround(v1y * v2x));
    return Math.abs(Math.atan2(det, dot));
}