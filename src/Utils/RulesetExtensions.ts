//MIT License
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

import type {HasSliderVelocity} from "../Interfaces/HitObjects/HasSliderVelocity";
import {BeatmapDifficulty} from "../Parse/Sections/BeatmapDifficulty";
import type {TimingControlPoint} from "../Parse/Sections/ControlPoints/TimingControlPoint";
import {toF32, toInt} from "./ConvertNumber";
import {clamp, roundHalfEven} from "./MathUtils";

/** Shared ruleset formulas for legacy timing precision, circle scaling, and difficulty star ratings. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class RulesetExtensions {
    /**
     * Computes a hit object's effective beat length in milliseconds, replicating osu!stable's `float32`
     * slider-velocity clamping (`0.1x`–`10x` for osu!/catch, `0.01x`–`10x` for taiko/mania).
     *
     * @param obj - Hit object providing `sliderVelocityMultiplier`.
     * @param timingPoint - Active uninherited timing point supplying base `beatLength`.
     * @param ruleset - Ruleset identifier (`"osu"`, `"fruits"`, `"taiko"`, or `"mania"`).
     * @throws If `ruleset` is not one of the four supported ruleset identifiers.
     */
    public static getPrecisionAdjustedBeatLength(
        obj: HasSliderVelocity, timingPoint: TimingControlPoint, ruleset: string
    ): number {
        const sliderVelocityAsBeatLength = -100 / obj.sliderVelocityMultiplier;
        let bpmMultiplier: number;

        switch (ruleset) {
            case "osu":
            case "fruits":
                bpmMultiplier = sliderVelocityAsBeatLength < 0
                    ? clamp(toF32(-sliderVelocityAsBeatLength), 10, 1000) / 100
                    : 1;
                break;

            case "taiko":
            case "mania":
                bpmMultiplier = sliderVelocityAsBeatLength < 0
                    ? clamp(toF32(-sliderVelocityAsBeatLength), 10, 10000) / 100
                    : 1;
                break;

            default:
                throw new Error(`Invalid ruleset: ${ruleset}`);
        }

        return timingPoint.beatLength * bpmMultiplier;
    }

    /**
     * Calculates hit object radius scale from a beatmap's circle size (`CS`) using `float32` math.
     *
     * @param circleSize - Effective circle size value.
     * @param applyFudge - When `true`, multiplies the result by osu!stable's `1.00041` rounding allowance.
     */
    public static calculateScaleFromCircleSize(circleSize: number, applyFudge = false): number {
        const broken_gamefield_rounding_allowance = toF32(1.00041);
        const value = toF32(1 - toF32(0.7) * BeatmapDifficulty.difficultyRange(circleSize));
        let scale = toF32(value / 2);

        if (applyFudge)
            scale = toF32(scale * broken_gamefield_rounding_allowance);

        return scale;
    }

    /**
     * Computes osu!stable's legacy integer difficulty multiplier ("peppy stars") from HP, OD, CS,
     * and hit object density (`objectLength / drainLength`), rounded with {@link roundHalfEven}.
     *
     * @param difficulty - Beatmap difficulty attributes (HP, OD, CS).
     * @param objectLength - Total number of hit objects.
     * @param drainLength - Drain time in whole seconds (defaults to maximum density `16` when `0`).
     */
    public static calculateDifficultyPeppyStars(
        difficulty: BeatmapDifficulty, objectLength: number, drainLength: number
    ): number {
        const objectToDrainRatio = drainLength !== 0
            ? clamp(toF32(toF32(objectLength / drainLength) * 8), 0, 16)
            : 16;

        const total = difficulty.drainRate + difficulty.overallDifficulty +
            difficulty.circleSize + objectToDrainRatio;

        const rounded = roundHalfEven(total / 38 * 5);

        return toInt(rounded);
    }
}