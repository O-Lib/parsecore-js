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

import type {HasComboInformation} from "../../Interfaces/HitObjects/HasComboInformation";
import type {HasPosition} from "../../Interfaces/HitObjects/HasPosition";
import type {HasTimePreempt} from "../../Interfaces/HitObjects/HasTimePreempt";
import {BeatmapDifficulty, DifficultyRange} from "../../Parse/Sections/BeatmapDifficulty";
import type {ControlPointInfo} from "../../Parse/Sections/ControlPointInfo";
import type {Judgement} from "../../Ruleset/Judgements";
import {HitObject} from "../../Ruleset/Objects/HitObject";
import type {HitWindows} from "../../Ruleset/Score/HitWindows";
import {toF32} from "../../Utils/ConvertNumber";
import {RulesetExtensions} from "../../Utils/RulesetExtensions";
import {Vector2} from "../../Utils/Vector2";
import {OsuJudgement} from "../Judgements";
import {OsuHitWindows} from "../Score/OsuHitWindows";

/** Base class for osu!standard playable objects, providing playfield position, approach timing, scaling, combo tracking, and stacking offsets. */
export abstract class OsuHitObject extends HitObject implements HasComboInformation, HasPosition, HasTimePreempt {
    private _scale: number = 1;
    private _position: Vector2 = Vector2.zero;
    private _stackHeight: number = 0;

    /** Unscaled hit object radius in osu!pixels (`64`). */
    public static readonly object_radius = 64;
    /** Base slider distance traversed per beat before applying the beatmap slider multiplier, in osu!pixels (`100`). */
    public static readonly base_scoring_distance = 100;

    /** Minimum approach preempt time at AR 10, in milliseconds (`450`). */
    public static readonly preempt_min = 450;
    /** Midpoint approach preempt time at AR 5, in milliseconds (`1200`). */
    public static readonly preempt_mid = 1200;
    /** Maximum approach preempt time at AR 0, in milliseconds (`1800`). */
    public static readonly preempt_max = 1800;
    /** Difficulty range mapping approach rate (AR 0 / 5 / 10) to approach preempt times in milliseconds. */
    public static readonly preempt_range = new DifficultyRange(
        OsuHitObject.preempt_max, OsuHitObject.preempt_mid, OsuHitObject.preempt_min
    );

    /** Time before {@link startTime} when the object begins appearing, in milliseconds. */
    public timePreempt: number = 600;
    /** Duration over which the object fades into full opacity, in milliseconds. */
    public timeFadeIn: number = 400;
    /** Whether this object starts a new combo color group. */
    public newCombo: boolean = false;
    /** Number of additional combo colors to skip when starting a new combo. */
    public comboOffset: number = 0;
    /** Zero-based position of this object within its current combo color group. */
    public indexInCurrentCombo: number = 0;
    /** Sequential combo group index incremented on each new combo. */
    public comboIndex: number = 0;
    /** Combo color index including accumulated {@link comboOffset} skips. */
    public comboIndexWithOffsets: number = 0;
    /** Whether this object is the final object in its combo color group. */
    public lastInCombo: boolean = false;

    /** Unstacked position of this object on the playfield, in osu!pixels. */
    public get position(): Vector2 {
        return this._position;
    }

    public set position(value: Vector2) {
        this._position = value;
    }

    /**
     * Horizontal playfield coordinate in osu!pixels.
     * Assigning a new value replaces {@link position} with a new {@link Vector2}.
     */
    public get x(): number {
        return this.position.x;
    }

    public set x(value: number) {
        this.position = new Vector2(value, this.position.y);
    }

    /**
     * Vertical playfield coordinate in osu!pixels.
     * Assigning a new value replaces {@link position} with a new {@link Vector2}.
     */
    public get y(): number {
        return this.position.y;
    }

    public set y(value: number) {
        this.position = new Vector2(this.position.x, value);
    }

    /** Size scale factor derived from circle size, narrowed to a 32-bit float (`float32`) on assignment. */
    public get scale(): number {
        return this._scale;
    }

    public set scale(value: number) {
        this._scale = toF32(value);
    }

    /**
     * Number of stack steps applied to this object.
     * Assigning a new value propagates the same stack height to all nested {@link OsuHitObject} instances.
     */
    public get stackHeight(): number {
        return this._stackHeight;
    }

    public set stackHeight(value: number) {
        this._stackHeight = value;

        for (const nested of this.nestedHitObjects)
            if (nested instanceof OsuHitObject)
                nested.stackHeight = value;
    }

    /** Playfield displacement produced by {@link stackHeight} and {@link scale} (`stackHeight * scale * -6.4` on both axes, in 32-bit float precision). */
    public get stackOffset(): Vector2 {
        return new Vector2(toF32(this.stackHeight * this.scale) * toF32(-6.4));
    }

    /** Playfield position after applying {@link stackOffset}, in osu!pixels. */
    public get stackedPosition(): Vector2 {
        return this.position.add(this.stackOffset);
    }

    /** Unstacked end position of this object in osu!pixels (same as {@link position} for non-slider objects). */
    public get endPosition(): Vector2 {
        return this.position;
    }

    /** End position after applying {@link stackOffset}, in osu!pixels. */
    public get stackedEndPosition(): Vector2 {
        return this.endPosition.add(this.stackOffset);
    }

    /** Scaled hit circle radius in osu!pixels (`object_radius * scale`). */
    public get radius(): number {
        return OsuHitObject.object_radius * this.scale;
    }

    /** Whether this hit object is treated as a spinner for combo reset calculations. */
    protected get isSpinner(): boolean {
        return false;
    }

    /**
     * Updates combo indices and marks the previous object's {@link lastInCombo} flag when starting a new combo.
     * Starts a new combo for any non-spinner object that has {@link newCombo} set, is the first object, or follows a spinner.
     *
     * @param lastObject - Previous combo-bearing hit object in the beatmap, if any.
     */
    public updateComboInformation(lastObject?: HasComboInformation) {
        let index = lastObject?.comboIndex ?? 0;
        let indexWithOffsets = lastObject?.comboIndexWithOffsets ?? 0;
        let inCurrentCombo = lastObject !== undefined ? lastObject.indexInCurrentCombo + 1 : 0;

        const lastObjectIsSpinner = lastObject instanceof OsuHitObject && lastObject.isSpinner;

        if (!this.isSpinner && (this.newCombo || lastObject === undefined || lastObjectIsSpinner)) {
            inCurrentCombo = 0;
            index++;
            indexWithOffsets += this.comboOffset + 1;

            if (lastObject)
                lastObject.lastInCombo = true;
        }

        this.comboIndex = index;
        this.comboIndexWithOffsets = indexWithOffsets;
        this.indexInCurrentCombo = inCurrentCombo;
    }

    /**
     * Computes osu!standard {@link timePreempt}, {@link timeFadeIn}, and {@link scale}
     * from approach rate and circle size in addition to base control-point defaults.
     *
     * @param controlPointInfo - Beatmap timing and effect control points.
     * @param difficulty - Beatmap difficulty settings.
     */
    protected override applyDefaultsToSelf(controlPointInfo: ControlPointInfo, difficulty: BeatmapDifficulty) {
        super.applyDefaultsToSelf(controlPointInfo, difficulty);
        this.timePreempt = BeatmapDifficulty.difficultyRangeInt(difficulty.approachRate, OsuHitObject.preempt_range);
        this.timeFadeIn = 400 * Math.min(1, this.timePreempt / OsuHitObject.preempt_min);
        this.scale = RulesetExtensions.calculateScaleFromCircleSize(difficulty.circleSize, true);
    }

    /** Creates {@link OsuHitWindows} for osu!standard timing judgement windows. */
    protected override createHitWindows(): HitWindows {
        return new OsuHitWindows();
    }
}

/** Standard clickable osu! hit circle. */
export class HitCircle extends OsuHitObject {
    /** Creates an {@link OsuJudgement} for this hit circle. */
    public override createJudgement(): Judgement {
        return new OsuJudgement();
    };
}