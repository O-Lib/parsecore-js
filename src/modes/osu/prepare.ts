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

import {type BakedCurve, getSliderCurve, type Point2D, sampleRepeatingCurve} from "../../core/curve/slider-curve";
import {assertNestedLimit, MilestoneKind, visitSliderMilestones} from "../../core/curve/slider-events";
import {clamp} from "../../core/math";
import {applyDifficultyMods, hasMod, ModFlag, type ResolvedMods} from "../../core/mods";
import {adjustedBeatLength, circleSizeScale} from "../../core/scaling";
import {beatLengthAt, sliderVelocityAt} from "../../core/search";
import type {BeatmapData, DifficultyParams} from "../../core/types";
import {osuApproachTiming, osuTimingWindows} from "../../core/windows";
import {applyOsuStacking} from "./stacking";
import {OsuObjectKind, type OsuPreparedMap} from "./types";

/** Base slider distance traversed per beat at slider multiplier 1.0 (in osu!px). */
const BASE_SCORING_DISTANCE = 100;
/** Unscaled osu! hit circle radius in osu!px (at scale 1.0). */
const OBJECT_RADIUS = 64;
/** Height of the osu!standard playfield in osu!px, used for Hard Rock vertical flips. */
const PLAYFIELD_HEIGHT = 384;

/** Bundled prepared osu! beatmap alongside effective difficulty parameters and base timing windows. */
export interface OsuPreparedBundle {
    readonly map: OsuPreparedMap;
    readonly effectiveDifficulty: DifficultyParams;
    readonly greatWindow: number;
    readonly okWindow: number;
    readonly mehWindow: number;
}

/**
 * Converts a parsed {@link BeatmapData} into an osu!standard SoA representation with mods applied.
 *
 * Applies difficulty mods (HR/EZ/DA), flips coordinates vertically for Hard Rock, bakes slider
 * curves and milestone counts (ticks/repeats/combo), and computes hit object stacking.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Resolved osu!standard mod set.
 * @returns Prepared SoA map, effective difficulty settings, and base (unscaled by clock rate) timing windows.
 */
export function prepareOsuBeatmap(beatmap: BeatmapData, mods: ResolvedMods): OsuPreparedBundle {
    // 1. Resolve effective difficulty parameters, circle radius, approach timing, and hit windows.
    const eff = applyDifficultyMods(beatmap.difficulty, mods);
    const scale = circleSizeScale(eff.cs, true);
    const radius = OBJECT_RADIUS * scale;
    const {preempt: timePreempt, fadeIn: timeFadeIn} = osuApproachTiming(eff.ar);
    const windows = osuTimingWindows(eff.od);
    const flipY = hasMod(mods, ModFlag.HR);
    const raw = beatmap.objects;
    const n = raw.length;

    // 2. Allocate SoA typed arrays for hit object kinematics and coordinates.
    const kind = new Uint8Array(n);
    const startTime = new Float64Array(n);
    const endTime = new Float64Array(n);
    const spanDuration = new Float64Array(n);
    const velocity = new Float64Array(n);
    const tickDistance = new Float64Array(n);
    const repeats = new Int32Array(n);
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    const endX = new Float32Array(n);
    const endY = new Float32Array(n);
    const stackHeight = new Int32Array(n);
    const stackedX = new Float32Array(n);
    const stackedY = new Float32Array(n);
    const stackedEndX = new Float32Array(n);
    const stackedEndY = new Float32Array(n);
    const curves: (BakedCurve | undefined)[] = new Array(n);
    const sliderTickCount = new Int32Array(n);
    const sliderComboCount = new Int32Array(n);

    const timing = beatmap.timing;
    const isPreV8 = beatmap.formatVersion < 8;
    const tmpPt: Point2D = {x: 0, y: 0};

    let hitCircleCount = 0;
    let sliderCount = 0;
    let spinnerCount = 0;
    let maxCombo = 0;
    let largeTickCount = 0;

    // 3. Populate per-object geometry, slider curves/milestones, and combo counts.
    for (let i = 0; i < n; i++) {
        const obj = raw[i];
        const ox = Math.fround(obj.x);
        const oy = Math.fround(obj.y);
        startTime[i] = obj.startTime;

        if (obj.kind === "slider") {
            kind[i] = OsuObjectKind.Slider;
            sliderCount++;

            const px = ox;
            const py = flipY ? Math.fround(PLAYFIELD_HEIGHT - oy) : oy;
            x[i] = px;
            y[i] = py;

            const curve = getSliderCurve(obj, true, flipY);
            curves[i] = curve;

            const sv = clamp(obj.sliderVelocity, 0.1, 10);
            const beatLen = beatLengthAt(timing, obj.startTime);
            const vel = (BASE_SCORING_DISTANCE * eff.sliderMultiplier)
                / adjustedBeatLength(sv, beatLen, "osu");

            // Beatmap format < 8 divided tick distance by the inherited slider velocity multiplier.
            const tickDistMult = isPreV8 ? 1 / sliderVelocityAt(timing, obj.startTime) : 1;
            const tickDist = obj.generateTicks
                ? ((vel * beatLen) / eff.sliderTickRate) * tickDistMult
                : Number.POSITIVE_INFINITY;

            const rep = obj.repeats;
            const spans = rep + 1;
            const end = obj.startTime + (spans * curve.distance) / vel;
            const duration = end - obj.startTime;
            const spanDur = duration / spans;

            repeats[i] = rep;
            velocity[i] = vel;
            tickDistance[i] = tickDist;
            endTime[i] = end;
            spanDuration[i] = spanDur;

            sampleRepeatingCurve(curve, rep, 1, tmpPt);
            endX[i] = Math.fround(px + tmpPt.x);
            endY[i] = Math.fround(py + tmpPt.y);

            let ticks = 0;
            let repEvents = 0;
            visitSliderMilestones(
                obj.startTime,
                spanDur,
                vel,
                tickDist,
                curve.distance,
                spans,
                (mKind) => {
                    if (mKind === MilestoneKind.Tick)
                        ticks++;
                    else if (mKind === MilestoneKind.Repeat)
                        repEvents++;

                    assertNestedLimit(largeTickCount + ticks + repEvents);
                }
            );

            // Head + tail (2) plus intermediate ticks and repeat reversals.
            const comboForSlider = 2 + ticks + repEvents;

            sliderTickCount[i] = ticks;
            sliderComboCount[i] = comboForSlider;
            maxCombo += comboForSlider;
            largeTickCount += ticks + repEvents;
        } else if (obj.kind === "spinner" || obj.kind === "hold") {
            kind[i] = OsuObjectKind.Spinner;
            spinnerCount++;
            maxCombo++;

            x[i] = ox;
            // Spinners stay centered; mania-converted hold notes still flip vertically under HR.
            y[i] = flipY && obj.kind === "hold" ? Math.fround(PLAYFIELD_HEIGHT - oy) : oy;

            endX[i] = x[i];
            endY[i] = y[i];
            endTime[i] = obj.endTime;
        } else {
            kind[i] = OsuObjectKind.Circle;
            hitCircleCount++;
            maxCombo++;

            const py = flipY ? Math.fround(PLAYFIELD_HEIGHT - oy) : oy;
            x[i] = ox;
            y[i] = py;
            endX[i] = ox;
            endY[i] = py;
            endTime[i] = obj.startTime;
        }
    }

    const map: OsuPreparedMap = {
        count: n,
        kind,
        startTime,
        endTime,
        spanDuration,
        velocity,
        tickDistance,
        repeats,
        x,
        y,
        endX,
        endY,
        stackHeight,
        stackedX,
        stackedY,
        stackedEndX,
        stackedEndY,
        curves,
        sliderTickCount,
        sliderComboCount,
        scale,
        radius,
        timePreempt,
        timeFadeIn,
        greatWindowFull: windows.great * 2,
        hitCircleCount,
        sliderCount,
        spinnerCount,
        maxCombo,
        largeTickCount
    };

    // 4. Compute stack heights and populate stacked start/end positions in place.
    applyOsuStacking(map, beatmap.formatVersion, beatmap.stackLeniency, scale);

    return {
        map,
        effectiveDifficulty: eff,
        greatWindow: windows.great,
        okWindow: windows.ok,
        mehWindow: windows.meh
    };
}
