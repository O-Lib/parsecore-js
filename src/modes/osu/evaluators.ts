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
    bpmToMs,
    clamp,
    degToRad,
    distance,
    lerp,
    msToBpm,
    pNorm,
    pow,
    sigmoid,
    smootherstep,
    smoothstep,
    symmetricSmoothstep,
    unlerp,
} from "../../core/math";
import {
    doubleTapFeasibility,
    MIN_DELTA_TIME,
    NORMALISED_DIAMETER,
    NORMALISED_RADIUS,
    type OsuDifficultySeries,
    osuOpacityAt,
} from "./difficulty-objects";
import {OsuObjectKind, type OsuPreparedMap} from "./types";

// Precomputed angle thresholds (radians) used by snap/flow/reading angle heuristics.
const DEG_11_25 = degToRad(11.25);
const DEG_30 = degToRad(30);
const DEG_40 = degToRad(40);
const DEG_45 = degToRad(45);
const DEG_60 = degToRad(60);
const DEG_110 = degToRad(110);
const DEG_140 = degToRad(140);

const AGILITY_DIST_CAP = NORMALISED_DIAMETER * 1.2;
const READING_WINDOW_MS = 3000;
const READING_DIST_THRESHOLD = NORMALISED_DIAMETER * 1.5;

// Reusable scratch tables tracking unique rhythm islands within a single evaluateRhythm call.
const MAX_RHYTHM_HISTORY = 32;
const islandDeltaBuf = new Int32Array(MAX_RHYTHM_HISTORY);
const islandCountBuf = new Int32Array(MAX_RHYTHM_HISTORY);
const islandOccBuf = new Int32Array(MAX_RHYTHM_HISTORY);

/**
 * Evaluates short-range cursor agility strain (fast small-distance movements and precision bursts).
 *
 * Caps movement distance at `1.2 * NORMALISED_DIAMETER`, weights heavily by `smallCircleBonus`,
 * and divides by `(1 - 0.2^(dt/1000))` to counteract aim strain decay over sparse intervals.
 *
 * @param s - Prepared osu! difficulty series.
 * @param index - Difficulty object index to evaluate.
 * @returns Raw agility strain contribution (`0` for spinners).
 */
export function evaluateAgility(s: OsuDifficultySeries, index: number): number {
    if (s.kind[index] === OsuObjectKind.Spinner)
        return 0;

    const travelDist = index > 0 ? s.lazyTravelDistance[index - 1] : 0;
    const dist = travelDist + s.lazyJumpDistance[index];
    const distScaled = Math.min(dist, AGILITY_DIST_CAP) / AGILITY_DIST_CAP;
    const dt = s.adjustedDeltaTime[index];

    let agility = (distScaled * 1000) / dt;
    agility *= pow(s.smallCircleBonus, 1.5);
    // Compensate for aim exponential decay (`0.2^(dt/1000)`) so raw strain represents steady-state value.
    agility *= 1 / (1 - pow(0.2, dt / 1000));

    return agility;
}

/**
 * Evaluates continuous flow-aim strain (spaced streams, curved patterns, and velocity transitions).
 *
 * Rewards sustained cursor velocity, angular velocity changes between consecutive turns, sharp
 * angle changes when circles do not all overlap, velocity jumps, and slider travel speed.
 *
 * @param s - Prepared osu! difficulty series.
 * @param map - Prepared beatmap (used for unnormalized circle radius in overlap checks).
 * @param index - Difficulty object index to evaluate.
 * @param withSliders - When `true`, uses lazy slider distances and adds slider travel velocity.
 * @returns Raw flow-aim strain (`0` for the first two transitions or spinner pairs).
 */
export function evaluateFlowAim(
    s: OsuDifficultySeries,
    map: OsuPreparedMap,
    index: number,
    withSliders: boolean,
): number {
    if (
        index <= 1 ||
        s.kind[index] === OsuObjectKind.Spinner ||
        s.kind[index - 1] === OsuObjectKind.Spinner
    )
        return 0;

    // 1. Compute base current/previous cursor velocities and timing-change multiplier.
    const prev = index - 1;
    const curDist = withSliders ? s.lazyJumpDistance[index] : s.jumpDistance[index];
    const prevDist = withSliders ? s.lazyJumpDistance[prev] : s.jumpDistance[prev];
    const curDt = s.adjustedDeltaTime[index];
    const prevDt = s.adjustedDeltaTime[prev];

    let curVel = curDist / curDt;
    if (s.kind[prev] === OsuObjectKind.Slider && withSliders) {
        const sliderDist = s.lazyTravelDistance[prev] + s.lazyJumpDistance[index];
        const sv = sliderDist / curDt;
        if (sv > curVel)
            curVel = sv;
    }

    const prevVel = prevDist / prevDt;
    let flow = curVel;
    flow *= Math.sqrt(s.smallCircleBonus);
    flow *=
        1 +
        Math.min(
            0.25,
            pow((Math.max(curDt, prevDt) - Math.min(curDt, prevDt)) / 50, 4),
        );

    // 2. Scale by angular velocity between consecutive turn angles.
    const curAngle = s.angle[index];
    const prevAngle = s.angle[prev];
    const hasCurAngle = !Number.isNaN(curAngle);
    const hasPrevAngle = !Number.isNaN(prevAngle);

    if (hasCurAngle && hasPrevAngle) {
        const diff = Math.abs(curAngle - prevAngle);
        const diffAdj = Math.sin(diff / 2) * 180;
        const angVel = diffAdj / (curDt * 0.1);
        flow *= 0.8 + Math.sqrt(angVel / 270);
    }

    // 3. Attenuate acute-angle and velocity-change buffs when three consecutive circles mutually overlap.
    let overlapWeight = 1;
    if (index > 2) {
        const prev2 = index - 2;
        const r = map.radius;
        const o1 = overlapFactor(s.stackedX[index], s.stackedY[index], s.stackedX[prev], s.stackedY[prev], r);
        const o2 = overlapFactor(s.stackedX[index], s.stackedY[index], s.stackedX[prev2], s.stackedY[prev2], r);
        const o3 = overlapFactor(s.stackedX[prev], s.stackedY[prev], s.stackedX[prev2], s.stackedY[prev2], r);
        overlapWeight = 1 - o1 * o2 * o3;
    }

    if (hasCurAngle)
        flow += curVel * angleAcuteness(curAngle) * overlapWeight;

    // 4. Add velocity-change bonus and optional slider travel contribution, then shape with power/taper.
    const maxVel = Math.max(prevVel, curVel);
    if (maxVel !== 0) {
        // Re-evaluate curVel without preceding slider travel so velocity diffs compare jump-to-jump.
        if (withSliders) curVel = curDist / curDt;
        const velDiff = Math.abs(prevVel - curVel);
        const distRatio = smoothstep(velDiff / Math.max(prevVel, curVel), 0, 1);
        const overlapVelBuff = Math.min(
            (NORMALISED_DIAMETER * 1.25) / Math.min(curDt, prevDt),
            velDiff,
        );

        flow += overlapVelBuff * distRatio * overlapWeight * 0.52;
    }

    if (s.kind[index] === OsuObjectKind.Slider && withSliders)
        flow += s.travelDistance[index] / s.travelTime[index];

    flow = pow(flow, 1.45);
    return flow * smootherstep(curDist, 0, NORMALISED_RADIUS);
}

/**
 * Evaluates discrete snap-aim strain (jumps, sharp back-and-forth turns, wide angles, and wiggles).
 *
 * Combines base jump velocity (nerfed by repetitive movement vectors), acute/wide-angle bonuses,
 * wiggle-pattern bonuses, velocity-change bonuses, and slider travel bonuses.
 *
 * @param s - Prepared osu! difficulty series.
 * @param index - Difficulty object index to evaluate.
 * @param withSliders - When `true`, uses lazy slider distances and adds slider travel bonus.
 * @returns Raw snap-aim strain (`0` for the first two transitions or spinner pairs).
 */
export function evaluateSnapAim(
    s: OsuDifficultySeries,
    index: number,
    withSliders: boolean,
): number {
    if (
        index <= 1 ||
        s.kind[index] === OsuObjectKind.Spinner ||
        s.kind[index - 1] === OsuObjectKind.Spinner
    )
        return 0;

    // 1. Base jump velocity scaled by vector-angle repetition nerf.
    const prev = index - 1;
    const curDist = withSliders ? s.lazyJumpDistance[index] : s.jumpDistance[index];
    const prevDist = withSliders ? s.lazyJumpDistance[prev] : s.jumpDistance[prev];
    const curDt = s.adjustedDeltaTime[index];
    const prevDt = s.adjustedDeltaTime[prev];

    let curVel = curDist / curDt;
    if (s.kind[prev] === OsuObjectKind.Slider && withSliders) {
        const sliderDist = s.lazyTravelDistance[prev] + s.lazyJumpDistance[index];
        const sv = sliderDist / curDt;
        if (sv > curVel)
            curVel = sv;
    }

    const prevVel = prevDist / prevDt;
    let snap = curVel * vectorAngleRepetition(s, index);

    // 2. Angle bonuses: acute snap-backs, wide directional changes, and consecutive mid-angle wiggles.
    const curAngle = s.angle[index];
    const prevAngle = s.angle[prev];

    if (!Number.isNaN(curAngle) && !Number.isNaN(prevAngle)) {
        const velInfluence = Math.min(curVel, prevVel);
        const minDt = Math.min(curDt, prevDt);
        const maxDt = Math.max(curDt, prevDt);

        let acuteBonus = 0;
        if (maxDt < 1.25 * minDt) {
            acuteBonus = angleAcuteness(curAngle);
            acuteBonus *= 0.08 + 0.92 * (1 - Math.min(acuteBonus, pow(angleAcuteness(prevAngle), 3)));
            acuteBonus *= velInfluence *
                smootherstep(msToBpm(curDt, 2), 300, 400) *
                smootherstep(curDist, 0, NORMALISED_DIAMETER * 2);
        }

        let wideBonus = angleWideness(curAngle);
        wideBonus *= 0.25 + 0.75 * (1 - Math.min(wideBonus, pow(angleWideness(prevAngle), 3)));

        const curDtPow = pow(curDt, 1.45);
        const prevDtPow = pow(prevDt, 1.45);
        let wideCurVel = curDist / curDtPow;
        const widePrevVel = prevDist / prevDtPow;

        if (s.kind[prev] === OsuObjectKind.Slider && withSliders) {
            const sliderDist = s.lazyTravelDistance[prev] + s.lazyJumpDistance[index];
            const wsv = sliderDist / curDtPow;
            if (wsv > wideCurVel)
                wideCurVel = wsv;
        }

        wideBonus *= Math.min(wideCurVel, widePrevVel);

        // Nerf wide-angle bonus on 1-2-1-2 back-and-forth patterns where objects i-1 and i-3 overlap.
        if (index >= 3) {
            const prev3 = index - 3;
            const d = distance(s.stackedX[prev], s.stackedY[prev], s.stackedX[prev3], s.stackedY[prev3]);
            if (d < 1)
                wideBonus *= 1 - 0.55 * (1 - d);
        }

        snap += Math.max(acuteBonus * 2.41, wideBonus * 9.67);

        const wiggleBonus = velInfluence *
            smootherstep(curDist, NORMALISED_RADIUS, NORMALISED_DIAMETER) *
            pow(unlerp(curDist, NORMALISED_DIAMETER * 3, NORMALISED_DIAMETER), 1.8) *
            smootherstep(curAngle, DEG_110, DEG_60) *
            smootherstep(prevDist, NORMALISED_RADIUS, NORMALISED_DIAMETER) *
            pow(unlerp(prevDist, NORMALISED_DIAMETER * 3, NORMALISED_DIAMETER), 1.8) *
            smootherstep(prevAngle, DEG_110, DEG_60);

        snap += wiggleBonus * 1.02;
    }

    // 3. Velocity-change bonus, slider travel bonus, small-circle scaling, and decay compensation.
    if (Math.max(prevVel, curVel) !== 0) {
        if (withSliders)
            curVel = curDist / curDt;

        const velDiff = Math.abs(prevVel - curVel);
        const distRatio = smoothstep(velDiff / Math.max(prevVel, curVel), 0, 1);
        const minDt = Math.min(curDt, prevDt);
        const maxDt = Math.max(curDt, prevDt);
        const overlapVelBuff = Math.min((NORMALISED_DIAMETER * 1.25) / minDt, velDiff);
        const velChangeBonus = overlapVelBuff * distRatio * pow(minDt / maxDt, 2);
        snap += velChangeBonus * 0.9;
    }

    if (s.kind[index] === OsuObjectKind.Slider && withSliders) {
        const sliderBonus = s.travelDistance[index] / s.travelTime[index];
        snap += (sliderBonus < 1 ? sliderBonus : pow(sliderBonus, 0.75)) * 1.5;
    }

    snap *= s.smallCircleBonus;
    snap *= 1 / (1 - pow(0.03, pow(curDt / 1000, 0.65)));
    return snap;
}

/**
 * Evaluates raw tapping speed strain for object `index`.
 *
 * Applies a super-linear speed bonus above 200 BPM (1/4 streams), scales by a hit-window
 * strain-time clamp, compensates for speed decay (`0.3^(dt/1000)`), and nerfs notes that
 * can be double-tapped.
 *
 * @param s - Prepared osu! difficulty series.
 * @param index - Difficulty object index to evaluate.
 * @returns Raw tapping speed strain (`0` for spinners).
 */
export function evaluateSpeed(s: OsuDifficultySeries, index: number): number {
    if (s.kind[index] === OsuObjectKind.Spinner)
        return 0;

    const dt = s.adjustedDeltaTime[index];
    const doubleTapFactor = 1 - doubleTapFeasibility(s, index);

    // Slight hit-window leniency adjustment when delta time approaches the 300 window.
    const strainTime = dt / clamp(dt / s.hitWindowGreat / 0.93, 0.92, 1);
    let speedBonus = 0;

    if (msToBpm(strainTime) > 200)
        speedBonus = 0.75 * pow((bpmToMs(200) - strainTime) / 40, 2);

    let speed = ((1 + speedBonus) * 1000) / strainTime;
    speed *= 1 / (1 - pow(0.3, dt / 1000));

    return speed * doubleTapFactor;
}

/**
 * Evaluates the rhythm complexity multiplier (`>= 1`) for object `index` over a 5-second / 32-note history.
 *
 * Groups consecutive equal-delta notes into "rhythm islands", scores non-integer timing-ratio
 * transitions between islands, discounts sliders, repeated islands, and double-tappable transitions,
 * and decays older transitions by both elapsed time and note count.
 *
 * @param s - Prepared osu! difficulty series.
 * @param index - Difficulty object index to evaluate.
 * @returns Rhythm multiplier applied to speed strain (`0` for spinners).
 */
export function evaluateRhythm(s: OsuDifficultySeries, index: number): number {
    if (s.kind[index] === OsuObjectKind.Spinner)
        return 0;

    const HISTORY_TIME_MAX = 5000;
    const DELTA_MIN = 1e-7;
    const SENTINEL = 2147483647;

    let rhythmComplexitySum = 0;
    let islandDelta = SENTINEL;
    let islandCount = 1;
    let prevIslandDelta = SENTINEL;
    let prevIslandCount = 1;
    let startDifficulty = 0;
    let firstDeltaSwitch = false;
    let islandStored = 0;

    // Tolerance within which two delta times are treated as the same rhythm cadence.
    const epsilon = s.hitWindowGreat * 0.3;
    const historicalNoteCount = Math.min(index, MAX_RHYTHM_HISTORY);
    const curStartTime = s.startTime[index];

    // 1. Find the earliest historical note within both the 32-note cap and 5-second window.
    let rhythmStart = 0;
    while (
        rhythmStart < historicalNoteCount - 2 &&
        curStartTime - s.startTime[index - 1 - rhythmStart] < HISTORY_TIME_MAX
        ) {
        rhythmStart++;
    }

    let prevIdx = index - 1 - rhythmStart;
    let lastPrevIdx = index - 2 - rhythmStart;

    // 2. Walk forward through history, detecting island boundaries and accumulating complexity.
    for (let i = rhythmStart; i > 0; i--) {
        const curIdx = index - i;
        if (s.kind[curIdx] === OsuObjectKind.Spinner)
            continue;

        const timeDecay = (HISTORY_TIME_MAX - (curStartTime - s.startTime[curIdx])) / HISTORY_TIME_MAX;
        const noteDecay = (historicalNoteCount - i) / historicalNoteCount;
        const histDecay = Math.min(noteDecay, timeDecay);

        const curDelta = Math.max(s.deltaTime[curIdx], DELTA_MIN);
        const prevDelta = Math.max(s.deltaTime[prevIdx], DELTA_MIN);
        const deltaDiff = Math.abs(prevDelta - curDelta);

        if (islandDelta === SENTINEL) {
            islandDelta = Math.max(curDelta | 0, MIN_DELTA_TIME);
            islandCount = 1;
        }

        const ratio = Math.max(prevDelta, curDelta) / Math.min(prevDelta, curDelta);
        const diffMult = clamp(2 - ratio / 8, 0, 1);
        const windowPenalty = clamp((deltaDiff - epsilon) / epsilon, 0, 1);
        let effDiff = rhythmRatioDifficulty(ratio) * windowPenalty * diffMult;

        // Sliders allow snapping to either the lazy tracking end or the full tail; take the easier ratio.
        if (s.kind[prevIdx] === OsuObjectKind.Slider) {
            const lazyEndDelta = s.minimumJumpTime[curIdx];
            const lazyRatio = Math.max(lazyEndDelta, curDelta) / Math.min(lazyEndDelta, curDelta);
            const realEndDelta = s.lastObjectEndDeltaTime[curIdx];
            const realRatio = Math.max(realEndDelta, curDelta) / Math.min(realEndDelta, curDelta);

            const sliderEff = Math.min(
                rhythmRatioDifficulty(lazyRatio),
                rhythmRatioDifficulty(realRatio),
            );
            if (sliderEff < effDiff)
                effDiff = sliderEff;
        }

        if (deltaDiff < epsilon) {
            if (islandDelta === SENTINEL)
                islandDelta = Math.max(curDelta | 0, MIN_DELTA_TIME);

            islandCount++;
        }

        if (firstDeltaSwitch) {
            if (deltaDiff > epsilon) {
                // Discount sliders, parity-matched repeating islands, accelerating stairs, and speedups.
                if (s.kind[curIdx] === OsuObjectKind.Slider)
                    effDiff *= 0.5;

                if (
                    islandCount > 1 &&
                    prevIslandCount > 1 &&
                    Math.abs(islandDelta - prevIslandDelta) < epsilon &&
                    (islandCount & 1) === (prevIslandCount & 1)
                )
                    effDiff *= 0.5;

                if (
                    lastPrevIdx >= 0 &&
                    Math.max(s.deltaTime[lastPrevIdx], DELTA_MIN) > prevDelta + epsilon &&
                    prevDelta > curDelta + epsilon
                )
                    effDiff *= 0.125;

                if (prevIslandCount === islandCount)
                    effDiff *= 0.5;

                if (prevDelta > curDelta + epsilon)
                    effDiff *= 0.65;

                // Track repeated (delta, count) islands in module-level scratch arrays and diminish repeats.
                let found = false;
                for (let j = 0; j < islandStored; j++) {
                    if (
                        islandCountBuf[j] === islandCount &&
                        Math.abs(islandDeltaBuf[j] - islandDelta) < epsilon
                    ) {
                        if (
                            prevIslandCount === islandCount &&
                            Math.abs(prevIslandDelta - islandDelta) < epsilon
                        )
                            islandOccBuf[j]++;

                        const occ = islandOccBuf[j];
                        const pwr = sigmoid(islandDelta, 58.33, 0.24, 2.75);
                        effDiff *= Math.min(3 / occ, pow(1 / occ, pwr));
                        found = true;
                        break;
                    }
                }

                if (!found && islandCount > 0 && islandStored < MAX_RHYTHM_HISTORY) {
                    islandDeltaBuf[islandStored] = islandDelta;
                    islandCountBuf[islandStored] = islandCount;
                    islandOccBuf[islandStored] = 1;
                    islandStored++;
                }

                effDiff *= 1 - doubleTapFeasibility(s, prevIdx, curIdx) * 0.75;

                if (islandCount > 1)
                    rhythmComplexitySum += Math.sqrt(effDiff * startDifficulty) * histDecay;
                else
                    rhythmComplexitySum += 0.7 * histDecay;


                startDifficulty = effDiff;
                if (prevDelta + epsilon < curDelta)
                    firstDeltaSwitch = false;

                prevIslandDelta = islandDelta;
                prevIslandCount = islandCount;
                islandDelta = Math.max(curDelta | 0, MIN_DELTA_TIME);
                islandCount = 1;
            }
        } else if (prevDelta > curDelta + epsilon) {
            // Enter an active rhythm island on the first speedup transition.
            firstDeltaSwitch = true;
            if (s.kind[curIdx] === OsuObjectKind.Slider)
                effDiff *= 0.6;
            if (s.kind[prevIdx] === OsuObjectKind.Slider)
                effDiff *= 0.6;

            startDifficulty = effDiff;
            islandDelta = Math.max(curDelta | 0, MIN_DELTA_TIME);
            islandCount = 1;
        }

        lastPrevIdx = prevIdx;
        prevIdx = curIdx;
    }

    // Long uniform streams (islandCount -> 22) taper rhythm bonus back down toward 1.0.
    rhythmComplexitySum *= unlerp(islandCount, 22, 3);
    return Math.sqrt(4 + rhythmComplexitySum * 0.95) / 2;
}

/**
 * Evaluates reading difficulty for object `index` by combining note density, Hidden fade-out,
 * and high-AR short preempt pressure via an L1.5 norm.
 *
 * @param s - Prepared osu! difficulty series.
 * @param map - Prepared beatmap (used for opacity sampling).
 * @param index - Difficulty object index to evaluate.
 * @param hidden - Whether the Hidden (`HD`) mod is active.
 * @returns Raw reading strain (`0` for the first object or spinners).
 */
export function evaluateReading(
    s: OsuDifficultySeries,
    map: OsuPreparedMap,
    index: number,
    hidden: boolean,
): number {
    if (index === 0 || s.kind[index] === OsuObjectKind.Spinner)
        return 0;

    const dt = s.adjustedDeltaTime[index];
    const velocity = Math.max(1, s.lazyJumpDistance[index] / dt);
    const curStart = s.startTime[index];
    const curRawStart = s.rawStartTime[index];
    const preempt = s.preempt;

    // 1. Measure future visible note density (objects already visible when `index` is hit).
    let futureDensity = 0;
    for (let k = index + 1; k < s.count; k++) {
        const diff = s.startTime[k] - curStart;
        if (diff > READING_WINDOW_MS || curStart < s.startTime[k] - preempt)
            break;

        const timeNerf = clamp(2 - diff / (READING_WINDOW_MS / 2), 0, 1);
        futureDensity += osuOpacityAt(s, map, k, curRawStart, false) * timeNerf;
    }

    // 2. Measure past visual clutter (how visible `index` already was during earlier spaced notes).
    let pastInfluence = 0;
    const minPastStart = curStart - preempt;
    for (let k = index - 1; k >= 0; k--) {
        const loopStart = s.startTime[k];
        const diff = curStart - loopStart;
        if (diff > READING_WINDOW_MS || loopStart < minPastStart)
            break;

        let infl = osuOpacityAt(s, map, index, s.rawStartTime[k], false);
        infl *= smootherstep(s.lazyJumpDistance[k], 15, READING_DIST_THRESHOLD);
        infl *= clamp(2 - diff / (READING_WINDOW_MS / 2), 0, 1);
        pastInfluence += infl;
    }

    // 3. Combine density, Hidden fade-out (plus fully invisible stacked notes), and high-AR preempt.
    const angleNerf = readingConstantAngleNerf(s, index);

    let futureIncrease = Math.sqrt(futureDensity);
    if (index + 1 < s.count)
        futureIncrease *= smootherstep(s.lazyJumpDistance[index + 1], 15, READING_DIST_THRESHOLD);

    let densityDiff = pow(pastInfluence + futureIncrease, 1.7) * 0.4 * angleNerf * velocity;
    densityDiff = Math.max(0, densityDiff - 2.5);
    densityDiff = pow(densityDiff, 0.45) * 2.4;

    let hiddenDiff = 0;
    if (hidden) {
        const preemptFactor = pow(preempt, 2.2) * 0.01;
        const densityFactor = pow(futureDensity + pastInfluence, 3.3) * 3;
        hiddenDiff = pow((preemptFactor + densityFactor) * angleNerf * velocity * 0.01, 0.4) * 0.28;

        // Extra penalty when a stacked note has already faded to 0 opacity by the time the previous note is hit.
        const prev = index - 1;
        if (
            s.lazyJumpDistance[index] === 0 &&
            osuOpacityAt(s, map, index, s.rawStartTime[prev], true) === 0 &&
            s.startTime[prev] > minPastStart
        )
            hiddenDiff += (0.28 * 2500) / pow(dt, 1.5);
    }

    // Only applies when preempt < 500 ms (AR > 9.67 equivalent).
    const preemptDiff = (
        pow((500 - preempt + Math.abs(preempt - 500)) / 2, 2.5) / 140000
    ) * angleNerf * velocity;

    let reading = pNorm(1.5, preemptDiff, hiddenDiff, densityDiff);
    reading *= 1 / (1 - pow(0.8, dt / 1000));

    return reading;
}

/**
 * Evaluates Flashlight (`FL`) memorization and jump-sightread difficulty for object `index`.
 *
 * Looks back up to 10 preceding objects, accumulating distance/cumulative-time terms weighted by
 * stack nerfs and opacity bonuses, penalizes repeated angles, applies a Hidden synergy bonus,
 * and adds slider-tracking length difficulty.
 *
 * @param s - Prepared osu! difficulty series.
 * @param map - Prepared beatmap (used for stacked end positions, radius, and slider repeats).
 * @param index - Difficulty object index to evaluate.
 * @param hasHidden - Whether Hidden (`HD`) is active alongside Flashlight (`FL`).
 * @returns Raw Flashlight strain (`0` for spinners).
 */
export function evaluateFlashlight(
    s: OsuDifficultySeries,
    map: OsuPreparedMap,
    index: number,
    hasHidden: boolean,
): number {
    if (s.kind[index] === OsuObjectKind.Spinner)
        return 0;

    // Flashlight uses a 52 px reference radius (historical osu! FL formula constant).
    const scalingFactor = 52 / map.radius;
    const curX = s.stackedX[index];
    const curY = s.stackedY[index];
    const curAngle = s.angle[index];
    const hasCurAngle = !Number.isNaN(curAngle);

    let smallDistNerf = 1;
    let cumulativeTime = 0;
    let flDiff = 0;
    let lastIdx = index;
    let angleRepeats = 0;

    // 1. Accumulate jump velocity and angle repetitions across up to 10 preceding objects.
    const limit = Math.min(index, 10);
    for (let i = 0; i < limit; i++) {
        const prevIdx = index - 1 - i;
        cumulativeTime += s.adjustedDeltaTime[lastIdx];

        if (s.kind[prevIdx] !== OsuObjectKind.Spinner) {
            const prevMapIdx = s.mapIndex[prevIdx];
            const jumpDist = distance(
                map.stackedEndX[prevMapIdx],
                map.stackedEndY[prevMapIdx],
                curX,
                curY,
            );

            if (i === 0)
                smallDistNerf = Math.min(1, jumpDist / 75);

            const stackNerf = Math.min(1, s.lazyJumpDistance[prevIdx] / scalingFactor / 25);
            const opacityBonus = 1 + 0.4 *
                (1 - osuOpacityAt(s, map, index, s.rawStartTime[prevIdx], hasHidden));

            flDiff += (stackNerf * opacityBonus * scalingFactor * jumpDist) / cumulativeTime;

            const prevAngle = s.angle[prevIdx];
            if (hasCurAngle && !Number.isNaN(prevAngle) && Math.abs(prevAngle - curAngle) < 0.02)
                angleRepeats += Math.max(1 - 0.1 * i, 0);
        }

        lastIdx = prevIdx;
    }

    // 2. Square accumulated term, apply HD synergy and repetitive-angle nerf, then add slider bonus.
    flDiff = pow(smallDistNerf * flDiff, 2);
    if (hasHidden)
        flDiff *= 1.2;

    flDiff *= 0.2 + 0.8 / (angleRepeats + 1);

    if (s.kind[index] === OsuObjectKind.Slider) {
        const pixelTravel = s.lazyTravelDistance[index] / scalingFactor;
        let sliderBonus = pow(Math.max(0, pixelTravel / s.travelTime[index] - 0.5), 0.5) * pixelTravel;
        const reps = map.repeats[s.mapIndex[index]];
        if (reps > 0)
            sliderBonus /= reps + 1;

        flDiff += sliderBonus * 1.3;
    }

    return flDiff;
}

/** Smoothly maps an interior angle (radians) to `[0, 1]` where sharp angles (`<= 40°`) return `1`. */
function angleAcuteness(angle: number): number {
    return smoothstep(angle, DEG_140, DEG_40);
}

/** Smoothly maps an interior angle (radians) to `[0, 1]` where wide angles (`>= 140°`) return `1`. */
function angleWideness(angle: number): number {
    return smoothstep(angle, DEG_40, DEG_140);
}

/**
 * Returns a `[0, 1]` overlap weight between two circles of `radius` osu!px (`1` when centers are
 * within one radius, smoothly falling to `0` at `2 * radius`).
 */
function overlapFactor(ax: number, ay: number, bx: number, by: number, radius: number): number {
    const d = distance(ax, ay, bx, by);
    return clamp(1 - pow(Math.max(d - radius, 0) / radius, 2), 0, 1);
}

/**
 * Computes a snap-aim nerf multiplier (`<= 1`) for repetitive jump vector angles (e.g., uniform
 * back-and-forth 1-2 jumps or linear grids) over up to 6 equal-tempo preceding transitions.
 */
function vectorAngleRepetition(s: OsuDifficultySeries, index: number): number {
    const curAngle = s.angle[index];
    const lastAngle = s.angle[index - 1];
    if (Number.isNaN(curAngle) || Number.isNaN(lastAngle))
        return 1;

    const curDt = s.adjustedDeltaTime[index];
    const curVecAngle = s.normalisedVectorAngle[index];
    const hasCurVec = !Number.isNaN(curVecAngle);

    let constantAngleCount = 0;
    for (let i = 0; i < 6; i++) {
        const prevIdx = index - 1 - i;
        if (prevIdx < 0)
            break;

        const prevDt = s.adjustedDeltaTime[prevIdx];
        if (Math.max(curDt, prevDt) > 1.1 * Math.min(curDt, prevDt))
            break;

        const prevVecAngle = s.normalisedVectorAngle[prevIdx];
        if (hasCurVec && !Number.isNaN(prevVecAngle)) {
            const diff = Math.abs(curVecAngle - prevVecAngle);
            constantAngleCount += Math.cos(8 * Math.min(DEG_11_25, diff));
        }
    }

    const vecRep = pow(Math.min(0.5 / constantAngleCount, 1), 2);
    const stackFactor = smootherstep(s.lazyJumpDistance[index], 0, NORMALISED_DIAMETER);
    const angleDiffAdj = Math.cos(2 * Math.min(DEG_45, Math.abs(curAngle - lastAngle) * stackFactor));
    const baseNerf = 1 - 0.15 * angleAcuteness(lastAngle) * angleDiffAdj;

    return pow(baseNerf + (1 - baseNerf) * vecRep * 0.5 * stackFactor, 2);
}

/**
 * Scores how awkward a timing-ratio change is based on its fractional distance from an integer ratio.
 *
 * Integer multiples (e.g. `2.0` from 1/2 to 1/4) yield `1`, while fractional ratios (e.g. `1.5`
 * triplets or polyrhythms) peak at `14`.
 */
function rhythmRatioDifficulty(ratio: number): number {
    const frac = ratio - Math.trunc(ratio);
    return 1 + 26 * Math.min(0.5, symmetricSmoothstep(frac));
}

/**
 * Computes a reading nerf multiplier in `[0.2, 1]` that discounts visually predictable patterns
 * (constant-angle streams or alternating zig-zag angles) over the previous 2 seconds.
 */
function readingConstantAngleNerf(s: OsuDifficultySeries, index: number): number {
    const curStart = s.startTime[index];
    const curAngle = s.angle[index];
    const hasCurAngle = !Number.isNaN(curAngle);

    let constantAngleCount = 0;
    let k = 0;
    let timeGap = 0;
    let prev0 = index;
    let prev1 = -1;
    let prev2 = -1;

    while (timeGap < 2000) {
        const loopIdx = index - 1 - k;
        if (loopIdx < 0)
            break;

        const longFactor = 1 - unlerp(s.adjustedDeltaTime[loopIdx], 200, 2000);
        const loopAngle = s.angle[loopIdx];

        if (hasCurAngle && !Number.isNaN(loopAngle)) {
            const angleDiff = Math.abs(curAngle - loopAngle);
            let altDiff = Math.PI;

            // Detect alternating sharp/wide zig-zag angle pairs (e.g., regular geometric jumps).
            const a0 = s.angle[prev0];
            const a1 = prev1 >= 0 ? s.angle[prev1] : Number.NaN;
            const a2 = prev2 >= 0 ? s.angle[prev2] : Number.NaN;

            if (!Number.isNaN(a0) && !Number.isNaN(a1) && !Number.isNaN(a2)) {
                altDiff = Math.abs(a1 - loopAngle) + Math.abs(a2 - a0);
                const weight = unlerp((Math.min(loopAngle, a0) * 180) / Math.PI, 20, 5) *
                    unlerp((Math.max(loopAngle, a0) * 180) / Math.PI, 60, 120);

                altDiff = lerp(Math.PI, 0.1 * altDiff, weight);
            }

            const stackFactor = smootherstep(s.lazyJumpDistance[loopIdx], 0, NORMALISED_RADIUS);
            constantAngleCount += Math.cos(
                3 * Math.min(DEG_30, Math.min(angleDiff, altDiff) * stackFactor)
            ) * longFactor;
        }

        timeGap = curStart - s.startTime[loopIdx];
        k++;
        prev2 = prev1;
        prev1 = prev0;
        prev0 = loopIdx;
    }

    return clamp(2 / constantAngleCount, 0.2, 1);
}