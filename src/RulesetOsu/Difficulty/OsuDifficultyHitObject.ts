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

import {DifficultyHitObject} from "../../Ruleset/Difficulty/DifficultyHitObject";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import {TAIL_LENIENCY} from "../../Ruleset/Objects/Slider/SliderEventGenerator";
import {toF32} from "../../Utils/ConvertNumber";
import {pow, reverseLerp} from "../../Utils/DiffUtils";
import {clamp} from "../../Utils/MathUtils";
import type {Vector2} from "../../Utils/Vector2";
import {OsuModHidden} from "../Mods/OsuModHidden";
import {OsuHitObject} from "../Objects/OsuHitObject";
import {Slider, SliderRepeat, SliderTick} from "../Objects/Slider";
import {Spinner} from "../Objects/Spinner";

/** osu!standard difficulty hit object storing normalized jump distances, slider cursor tracking geometry, angles, and timing metrics. */
export class OsuDifficultyHitObject extends DifficultyHitObject {
    /** Reference circle radius used to normalize distances independent of circle size (`50`). */
    public static readonly normalised_radius = 50;
    /** Reference circle diameter (`2 * normalised_radius`). */
    public static readonly normalised_diameter = OsuDifficultyHitObject.normalised_radius * 2;
    /** Floor applied to delta and travel times in milliseconds to prevent extreme strain spikes (`25`). */
    public static readonly min_delta_time = 25;

    private static readonly maximum_slider_radius = toF32(
        OsuDifficultyHitObject.normalised_radius * toF32(2.4)
    );
    private static readonly assumed_slider_radius = toF32(
        OsuDifficultyHitObject.normalised_radius * toF32(1.8)
    );

    /** Underlying osu!standard hit object represented by this wrapper. */
    public declare baseObject: OsuHitObject;
    /** Preceding osu!standard hit object in the beatmap sequence. */
    public declare lastObject: OsuHitObject;

    /** Clock-rate-adjusted time since {@link lastObject}, clamped below at {@link min_delta_time} ms. */
    public readonly adjustedDeltaTime: number;
    /** Clock-rate-adjusted time elapsed since the previous difficulty object's end time, clamped below at {@link min_delta_time} ms. */
    public lastObjectEndDeltaTime: number;
    /** Normalized Euclidean distance between {@link lastObject}'s stacked position and {@link baseObject}'s stacked position (`float32`). */
    public jumpDistance: number = 0;
    /** Normalized distance from the previous object's lazy end cursor position to {@link baseObject}'s stacked position (`float32`). */
    public lazyJumpDistance: number = 0;
    /** Minimum normalized jump distance required after accounting for slider follow-circle leniency on {@link lastObject}. */
    public minimumJumpDistance: number = 0;
    /** Minimum clock-rate-adjusted jump time in milliseconds after subtracting {@link lastObject}'s lazy slider travel time, floored at {@link min_delta_time}. */
    public minimumJumpTime: number = 0;
    /** Normalized slider cursor travel distance scaled for repeat count (`0` for non-sliders). */
    public travelDistance: number = 0;
    /** Clock-rate-adjusted lazy slider travel duration in milliseconds, floored at {@link min_delta_time} (`0` for non-sliders). */
    public travelTime: number = 0;
    /** Final cursor position reached by minimal-movement tracking across a slider, or `undefined` for non-sliders. */
    public lazyEndPosition?: Vector2;
    /** Total normalized cursor movement required to track a slider within the assumed follow-circle radius. */
    public lazyTravelDistance: number = 0;
    /** Unscaled slider tracking duration from slider start to tracking end (respecting tail leniency and final tick), in milliseconds. */
    public lazyTravelTime: number = 0;
    /** Minimum turning angle in radians formed with the previous two objects (accounting for slider entry/exit geometry), or `undefined` when unavailable. */
    public angle?: number;
    /** First-quadrant orientation angle in radians (`atan2(|dy|, |dx|)`) of the jump vector from the previous cursor position. */
    public normalisedVectorAngle?: number;

    /**
     * Creates an osu!standard difficulty hit object and precomputes slider cursor tracking, normalized distances, and angles.
     *
     * @param hitObject - Underlying hit object.
     * @param lastObject - Immediately preceding hit object.
     * @param clockRate - Playback speed multiplier applied to timing values.
     * @param objects - Ordered list of difficulty hit objects constructed so far.
     * @param index - Zero-based index of this object in `objects`.
     */
    constructor(
        hitObject: HitObject, lastObject: HitObject, clockRate: number, objects: DifficultyHitObject[], index: number
    ) {
        super(hitObject, lastObject, clockRate, objects, index);

        const last = this.previous();

        this.adjustedDeltaTime = Math.max(this.deltaTime, OsuDifficultyHitObject.min_delta_time);
        this.lastObjectEndDeltaTime = last instanceof DifficultyHitObject
            ? Math.max(this.startTime - last.endTime, OsuDifficultyHitObject.min_delta_time)
            : this.adjustedDeltaTime;

        this.computeSliderCursorPosition();
        this.setDistances(clockRate);
    }

    /** Clock-rate-adjusted approach preempt duration, in milliseconds. */
    public get preempt(): number {
        return this.baseObject.timePreempt / this.clockRate;
    }

    /** Difficulty multiplier (`>= 1`) rewarding precision when {@link baseObject}'s radius is below `30` osu!pixels. */
    public get smallCircleBonus(): number {
        return Math.max(1, 1 + (30 - this.baseObject.radius) / 70);
    }

    /** Effective rate-adjusted overall difficulty inferred from {@link hitWindowGreat}. */
    public get overallDifficulty(): number {
        return (79.5 - this.hitWindowGreat / 2) / 6;
    }

    /**
     * Computes this object's visual opacity in `[0, 1]` at the unscaled timestamp `time`,
     * accounting for Hidden fade-out when `hidden` is `true`. Returns `0` after the object's start time.
     *
     * @param time - Beatmap timestamp in milliseconds (unscaled by clock rate).
     * @param hidden - Whether Hidden object fade-out is active.
     */
    public opacityAt(time: number, hidden: boolean): number {
        if (time > this.baseObject.startTime)
            return 0;

        const fadeInStartTime = this.baseObject.startTime - this.baseObject.timePreempt;
        const fadeInDuration = 400 * Math.min(1, this.baseObject.timePreempt / OsuHitObject.preempt_min);

        if (hidden) {
            const fadeOutStartTime = this.baseObject.startTime -
                this.baseObject.timePreempt + this.baseObject.timeFadeIn;

            const fadeOutDuration = this.baseObject.timePreempt * OsuModHidden.fade_out_duration_multiplier;

            return Math.min(
                clamp((time - fadeInStartTime) / fadeInDuration, 0, 1),
                1 - clamp((time - fadeOutStartTime) / fadeOutDuration, 0, 1)
            );
        }

        return clamp((time - fadeInStartTime) / fadeInDuration, 0, 1);
    }

    /**
     * Estimates how easily this note and `nextObject` can be double-tapped in `[0, 1]`
     * based on interval asymmetry, proximity relative to {@link hitWindowGreat}, and {@link lazyJumpDistance}.
     *
     * @param nextObject - Immediately following difficulty hit object, if any.
     */
    public calculateDoubleTapFeasibility(nextObject?: OsuDifficultyHitObject): number {
        if (nextObject === undefined)
            return 0;

        const currentDeltaTime = Math.max(1, this.deltaTime);
        const nextDeltaTime = Math.max(1, nextObject.deltaTime);
        const deltaDifference = Math.abs(nextDeltaTime - currentDeltaTime);

        const speedRatio = currentDeltaTime / Math.max(currentDeltaTime, deltaDifference);
        const windowRatio = pow(Math.min(1, currentDeltaTime / this.hitWindowGreat), 5);

        const distanceFactor = pow(
            reverseLerp(
                this.lazyJumpDistance,
                OsuDifficultyHitObject.normalised_diameter,
                OsuDifficultyHitObject.normalised_radius
            ),
            2
        );

        return 1 - pow(speedRatio, distanceFactor * (1 - windowRatio));
    }

    /** Populates normalized jump, lazy jump, minimum jump, slider travel metrics, and turn angles relative to preceding objects. */
    private setDistances(clockRate: number): void {
        if (this.baseObject instanceof Slider) {
            this.travelDistance = this.lazyTravelDistance * Math.max(
                1, pow(this.baseObject.repeatCount, 0.3)
            );
            this.travelTime = Math.max(this.lazyTravelTime / clockRate, OsuDifficultyHitObject.min_delta_time);
        }

        this.minimumJumpTime = this.adjustedDeltaTime;

        if (this.baseObject instanceof Spinner || this.lastObject instanceof Spinner)
            return;

        const scalingFactor = toF32(OsuDifficultyHitObject.normalised_radius / this.baseObject.radius);
        const lastDiffObject = this.previous() as OsuDifficultyHitObject | undefined;
        const lastLastDiffObject = this.previous(1) as OsuDifficultyHitObject | undefined;
        let lastCursorPosition = lastDiffObject !== undefined
            ? this.getEndCursorPosition(lastDiffObject)
            : this.lastObject.stackedPosition;

        this.jumpDistance = toF32(this.lastObject.stackedPosition
            .subtract(this.baseObject.stackedPosition)
            .length * scalingFactor);

        this.lazyJumpDistance = toF32(
            this.baseObject.stackedPosition.subtract(lastCursorPosition).length * scalingFactor
        );
        this.minimumJumpDistance = this.lazyJumpDistance;

        if (this.lastObject instanceof Slider && lastDiffObject !== undefined) {
            const lastTravelTime = Math.max(
                lastDiffObject.lazyTravelTime / clockRate,
                OsuDifficultyHitObject.min_delta_time
            );
            this.minimumJumpTime = Math.max(
                this.adjustedDeltaTime - lastTravelTime,
                OsuDifficultyHitObject.min_delta_time
            );

            const tailJumpDistance = toF32(this.lastObject.tailCircle!.stackedPosition
                .subtract(this.baseObject.stackedPosition)
                .length * scalingFactor);
            this.minimumJumpDistance = Math.max(
                0,
                Math.min(
                    this.lazyJumpDistance - toF32(
                        OsuDifficultyHitObject.maximum_slider_radius - OsuDifficultyHitObject.assumed_slider_radius
                    ),
                    toF32(tailJumpDistance - OsuDifficultyHitObject.maximum_slider_radius)
                )
            );
        }

        if (lastLastDiffObject !== undefined && !(lastLastDiffObject.baseObject instanceof Spinner)) {
            if (lastDiffObject!.baseObject instanceof Slider && lastDiffObject!.travelDistance > 0)
                lastCursorPosition = lastDiffObject!.baseObject.headCircle!.stackedPosition;

            const lastLastCursorPosition = this.getEndCursorPosition(lastLastDiffObject);
            const angle = this.calculateAngle(
                this.baseObject.stackedPosition, lastCursorPosition, lastLastCursorPosition
            );
            const sliderAngle = this.calculateSliderAngle(lastDiffObject!, lastLastCursorPosition);
            const v = this.baseObject.stackedPosition.subtract(lastCursorPosition);

            this.normalisedVectorAngle = Math.atan2(Math.abs(v.y), Math.abs(v.x));
            this.angle = Math.min(angle, sliderAngle);
        }
    }

    /** Simulates minimal cursor movement along a slider's nested ticks, repeats, and tail to compute {@link lazyEndPosition}, {@link lazyTravelDistance}, and {@link lazyTravelTime}. */
    private computeSliderCursorPosition(): void {
        if (!(this.baseObject instanceof Slider))
            return;

        if (this.lazyEndPosition !== undefined)
            return;

        const slider = this.baseObject;

        let trackingEndTime = Math.max(
            slider.startTime + slider.duration + TAIL_LENIENCY,
            slider.startTime + slider.duration / 2
        );

        let nestedObjects = slider.nestedHitObjects;
        let lastRealTick: SliderTick | undefined;

        for (const hitObject of slider.nestedHitObjects) {
            if (hitObject instanceof SliderTick)
                lastRealTick = hitObject;
        }

        if (lastRealTick && lastRealTick.startTime > trackingEndTime) {
            trackingEndTime = lastRealTick.startTime;
            nestedObjects = nestedObjects.filter(o => o !== lastRealTick);
            nestedObjects.push(lastRealTick);
        }

        this.lazyTravelTime = trackingEndTime - slider.startTime;

        let endTimeMin = this.lazyTravelTime / slider.spanDuration;
        if (endTimeMin % 2 >= 1)
            endTimeMin = 1 - endTimeMin % 1;
        else
            endTimeMin %= 1;

        this.lazyEndPosition = slider.stackedPosition.add(slider.path.positionAt(endTimeMin));

        let currentCursorPosition = slider.stackedPosition;
        const scalingFactor = OsuDifficultyHitObject.normalised_radius / slider.radius;

        for (let i = 1; i < nestedObjects.length; i++) {
            const currentMovementObj = nestedObjects[i] as OsuHitObject;
            let currentMovement = currentMovementObj.stackedPosition.subtract(currentCursorPosition);
            let currentMovementLength = scalingFactor * currentMovement.length;
            let requiredMovement = OsuDifficultyHitObject.assumed_slider_radius;

            if (i === nestedObjects.length - 1) {
                const lazyMovement = this.lazyEndPosition.subtract(currentCursorPosition);

                if (lazyMovement.length < currentMovement.length)
                    currentMovement = lazyMovement;

                currentMovementLength = scalingFactor * currentMovement.length;
            } else if (currentMovementObj instanceof SliderRepeat)
                requiredMovement = OsuDifficultyHitObject.normalised_radius;

            if (currentMovementLength > requiredMovement) {
                currentCursorPosition = currentCursorPosition
                    .add(currentMovement
                        .multiply(toF32((currentMovementLength - requiredMovement) / currentMovementLength)));

                currentMovementLength *= (currentMovementLength - requiredMovement) / currentMovementLength;
                this.lazyTravelDistance += currentMovementLength;
            }

            if (i === nestedObjects.length - 1)
                this.lazyEndPosition = currentCursorPosition;
        }
    }

    private getEndCursorPosition(difficultyHitObject: OsuDifficultyHitObject): Vector2 {
        return difficultyHitObject.lazyEndPosition ?? difficultyHitObject.baseObject.stackedPosition;
    }

    /** Computes the unsigned interior angle in radians between vectors `(lastLastPosition - lastPosition)` and `(currentPosition - lastPosition)` using 32-bit float determinant precision. */
    private calculateAngle(currentPosition: Vector2, lastPosition: Vector2, lastLastPosition: Vector2): number {
        const v1 = lastLastPosition.subtract(lastPosition);
        const v2 = currentPosition.subtract(lastPosition);
        const dot = v1.dot(v2);
        const det = toF32(toF32(v1.x * v2.y) - toF32(v1.y * v2.x));

        return Math.abs(Math.atan2(det, dot));
    }

    /** Computes the turn angle exiting `lastDifficultyObject`, using its penultimate nested object as the incoming reference when it is a moving slider. */
    private calculateSliderAngle(
        lastDifficultyObject: OsuDifficultyHitObject, lastLastCursorPosition: Vector2
    ): number {
        const lastCursorPosition = this.getEndCursorPosition(lastDifficultyObject);

        if (lastDifficultyObject.baseObject instanceof Slider && lastDifficultyObject.travelDistance > 0) {
            const secondLastNestedObject = lastDifficultyObject.baseObject.nestedHitObjects.at(-2) as OsuHitObject;
            lastLastCursorPosition = secondLastNestedObject.stackedPosition;
        }

        return this.calculateAngle(this.baseObject.stackedPosition, lastCursorPosition, lastLastCursorPosition);
    }
}