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

import {Direction} from "../../../Enums/Direction.ts";
import {DifficultyHitObject} from "../../../Ruleset/Difficulty/DifficultyHitObject.ts";
import type {HitObject} from "../../../Ruleset/Objects/HitObject.ts";
import {toF32} from "../../../Utils/ConvertNumber.ts";
import {clamp} from "../../../Utils/MathUtils.ts";
import type {PalpableCatchHitObject} from "../../Objects/PalpableCatchHitObject.ts";
import {Flow} from "./Flow.ts";

/** Difficulty hit object wrapper for osu!catch, normalizing horizontal coordinates to a reference catcher width and simulating minimum catcher movement between consecutive catchable objects. */
export class CatchDifficultyHitObject extends DifficultyHitObject {
    private readonly absolute_player_positioning_error = 16;
    /** Reference half-catcher width (`41`) to which all horizontal coordinates are scaled for circle-size-independent movement evaluation. */
    public static readonly normalized_half_catcher_width = 41;

    /** Underlying catchable object represented by this wrapper. */
    public declare baseObject: PalpableCatchHitObject;
    /** Immediately preceding catchable object evaluated before {@link baseObject}. */
    public declare lastObject: PalpableCatchHitObject;
    /** Horizontal position of {@link baseObject} scaled to {@link normalized_half_catcher_width}, stored as `float32`. */
    public readonly normalizedPosition: number;
    /** Horizontal position of {@link lastObject} scaled to {@link normalized_half_catcher_width}, stored as `float32`. */
    public readonly lastNormalizedPosition: number;
    /** Clock-rate-adjusted time delta since {@link lastObject}, floored at `40` ms to bound strain spikes. */
    public readonly strainTime: number;

    /** Simulated catcher center position in normalized coordinates after catching {@link baseObject}. */
    public playerPosition!: number;
    /** Simulated catcher center position in normalized coordinates before moving toward {@link baseObject}. */
    public lastPlayerPosition!: number;
    /** Signed normalized distance moved by the simulated catcher (`playerPosition - lastPlayerPosition` in `float32`), accounting for catcher width and positioning error margin. */
    public distanceMoved!: number;
    public distance!: number;
    public movementDirection: Direction = Direction.None;
    public flow: Flow;

    /**
     * Wraps a palpable osu!catch hit object, normalizes positions against `halfCatcherWidth`,
     * and computes simulated catcher movement state.
     *
     * @param hitObject - Current palpable hit object.
     * @param lastObject - Previous palpable hit object.
     * @param clockRate - Playback speed multiplier.
     * @param objects - Ordered list of difficulty hit objects constructed so far.
     * @param index - Zero-based index of this object in `objects`.
     * @param halfCatcherWidth - Effective half-catcher width in osu!pixels (including high-CS shrinkage).
     */
    constructor(
        hitObject: HitObject, lastObject: HitObject, clockRate: number, objects: DifficultyHitObject[], index: number,
        halfCatcherWidth: number, flows: Flow[]
    ) {
        super(hitObject, lastObject, clockRate, objects, index);

        const scalingFactor = toF32(CatchDifficultyHitObject.normalized_half_catcher_width / halfCatcherWidth);

        this.normalizedPosition = toF32(this.baseObject.effectiveX * scalingFactor);
        this.lastNormalizedPosition = toF32(this.lastObject.effectiveX * scalingFactor);
        this.strainTime = Math.max(40, this.deltaTime);

        this.setMovementState();

        const previous = this.previous() as CatchDifficultyHitObject;

        if (
            previous !== undefined &&
            (previous.flow.movementDirection === this.movementDirection || this.movementDirection === Direction.None)
        ) {
            previous.flow.add(this);
            this.flow = previous.flow;
        } else {
            this.flow = new Flow([this], flows, flows.length);
            flows.push(this.flow);
        }
    }

    /**
     * Simulates minimal catcher movement from the previous position to bring {@link baseObject}
     * within catcher reach (minus the `16`-unit positioning error buffer), snapping directly to
     * {@link normalizedPosition} when {@link lastObject} grants a hyperdash.
     */
    private setMovementState(): void {
        const previousCatchObject = this.previous() as CatchDifficultyHitObject;

        this.lastPlayerPosition = previousCatchObject?.playerPosition ?? this.lastNormalizedPosition;
        this.playerPosition = clamp(
            this.lastPlayerPosition,
            toF32(this.normalizedPosition - (
                CatchDifficultyHitObject.normalized_half_catcher_width - this.absolute_player_positioning_error
            )),
            toF32(this.normalizedPosition + (
                CatchDifficultyHitObject.normalized_half_catcher_width - this.absolute_player_positioning_error
            ))
        );
        this.distanceMoved = toF32(this.playerPosition - this.lastPlayerPosition);
        this.distance = toF32(this.normalizedPosition - this.lastNormalizedPosition);

        if (this.lastObject.hyperDash)
            this.playerPosition = this.normalizedPosition;

        this.movementDirection = Math.sign(this.distanceMoved) as Direction;
    }
}