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
import {HitObject} from "../../Ruleset/Objects/HitObject";
import {HitWindows} from "../../Ruleset/Score/HitWindows";
import {toF32, toInt} from "../../Utils/ConvertNumber";
import {clamp} from "../../Utils/MathUtils";
import {RulesetExtensions} from "../../Utils/RulesetExtensions";
import {Vector2} from "../../Utils/Vector2";
import {Catch} from "../Catch";

/** Base hit object for osu!catch, managing horizontal coordinates, approach preempt, circle-size scale, and combo tracking. */
export class CatchHitObject extends HitObject implements HasPosition, HasComboInformation, HasTimePreempt {
    /** Unscaled base hit object radius in osu!pixels (`64`). */
    public static readonly object_radius = 64;
    /** Minimum approach preempt time at AR 10, in milliseconds (`450`). */
    public static readonly preempt_min = 450;
    /** Approach preempt time at AR 5, in milliseconds (`1200`). */
    public static readonly preempt_mid = 1200;
    /** Maximum approach preempt time at AR 0, in milliseconds (`1800`). */
    public static readonly preempt_max = 1800;
    /** Difficulty range mapping beatmap approach rate to falling preempt duration in milliseconds. */
    public static readonly preempt_range = new DifficultyRange(
        CatchHitObject.preempt_max, CatchHitObject.preempt_mid, CatchHitObject.preempt_min
    );
    /** Fallback Y coordinate (`192`, vertical playfield center) assigned when converting objects without a Y position. */
    public static readonly default_legacy_convert_y = 192;

    private _originalX: number = 0;
    private _xOffset: number = 0;
    private _scale: number = 1;
    private _legacyConvertedY: number = CatchHitObject.default_legacy_convert_y;
    private _lastInCombo: boolean = false;

    /** Duration between object spawn at the top of the playfield and catch time, in milliseconds. */
    public timePreempt: number = 1000;
    /** Zero-based index of this object's top-level parent within the beatmap's hit object list, set during post-processing. */
    public indexInBeatmap: number = 0;
    /** Whether this object begins a new combo color group. */
    public newCombo: boolean = false;
    /** Number of combo colors to skip when starting a new combo. */
    public comboOffset: number = 0;
    /** Zero-based position of this object within its current combo group. */
    public indexInCurrentCombo: number = 0;
    /** One-based sequential combo group index, ignoring {@link comboOffset}. */
    public comboIndex: number = 0;
    /** One-based combo color index incorporating cumulative {@link comboOffset} skips. */
    public comboIndexWithOffsets: number = 0;

    /**
     * Base horizontal position before {@link xOffset} is applied, in osu!pixels.
     * Assigned values are narrowed to `float32`.
     */
    public get originalX(): number {
        return this._originalX;
    }

    public set originalX(value: number) {
        this._originalX = toF32(value);
    }

    /**
     * Alias for {@link originalX} implementing {@link HasPosition}.
     * Assigned values are narrowed to `float32`.
     */
    public get x(): number {
        return this.originalX
    }

    public set x(value: number) {
        this.originalX = value;
    }

    /**
     * Horizontal offset added to {@link originalX} during beatmap processing (Hard Rock, bananas, or tiny droplets), in osu!pixels.
     * Assigned values are narrowed to `float32`.
     */
    public get xOffset(): number {
        return this._xOffset;
    }

    public set xOffset(value: number) {
        this._xOffset = toF32(value);
    }

    /**
     * Visual and hitbox scale factor derived from beatmap circle size.
     * Assigned values are narrowed to `float32`.
     */
    public get scale(): number {
        return this._scale;
    }

    public set scale(value: number) {
        this._scale = toF32(value);
    }

    /**
     * Original Y coordinate preserved from beatmap conversion, in osu!pixels.
     * Assigned values are narrowed to `float32`.
     */
    public get legacyConvertedY(): number {
        return this._legacyConvertedY;
    }

    public set legacyConvertedY(value: number) {
        this._legacyConvertedY = toF32(value);
    }

    /**
     * Alias for {@link legacyConvertedY} implementing {@link HasPosition}.
     * Assigned values are narrowed to `float32`.
     */
    public get y(): number {
        return this.legacyConvertedY;
    }

    public set y(value: number) {
        this.legacyConvertedY = value;
    }

    /**
     * Position vector composed of {@link originalX} and {@link legacyConvertedY}, in osu!pixels.
     * Assigning updates both coordinates with `float32` narrowing.
     */
    public get position(): Vector2 {
        return new Vector2(this.originalX, this.legacyConvertedY);
    }

    public set position(value: Vector2) {
        this.x = value.x;
        this.y = value.y;
    }

    /** Whether this object is the final object in its combo group. */
    public get lastInCombo(): boolean {
        return this._lastInCombo
    }

    public set lastInCombo(value: boolean) {
        this._lastInCombo = value
    }

    /** Final horizontal catch coordinate (`originalX + xOffset` in `float32`), clamped to `[0, Catch.width]` osu!pixels. */
    public get effectiveX(): number {
        return clamp(toF32(this.originalX + this.xOffset), 0, Catch.width);
    }

    /** Deterministic integer seed derived by truncating {@link startTime} to a 32-bit integer. */
    public get randomSeed(): number {
        return toInt(this.startTime);
    }

    /** Whether this hit object is a {@link BananaShower}. */
    public get isBananaShower(): boolean {
        return false;
    }

    /**
     * Updates {@link comboIndex}, {@link comboIndexWithOffsets}, and {@link indexInCurrentCombo} relative
     * to the preceding object, starting a new combo on the first object, whenever {@link newCombo} is set,
     * or immediately after a banana shower.
     *
     * @param lastObject - Previous combo-bearing hit object, or `undefined` for the first object.
     */
    public updateComboInformation(lastObject?: HasComboInformation) {
        let index = lastObject?.comboIndex ?? 0;
        let indexWithOffsets = lastObject?.comboIndexWithOffsets ?? 0;
        let inCurrentCombo = lastObject !== undefined ? lastObject.indexInCurrentCombo + 1 : 0;

        const lastObjectIsBananaShower = lastObject instanceof CatchHitObject && lastObject.isBananaShower;

        if (!this.isBananaShower && (this.newCombo || lastObject === undefined || lastObjectIsBananaShower)) {
            inCurrentCombo = 0;
            index++;
            indexWithOffsets += this.comboOffset + 1;

            if (lastObject !== undefined)
                lastObject.lastInCombo = true;
        }

        this.comboIndex = index;
        this.comboIndexWithOffsets = indexWithOffsets;
        this.indexInCurrentCombo = inCurrentCombo;
    }

    /**
     * Applies base hit object defaults and computes {@link timePreempt} (using integer difficulty range
     * interpolation over {@link preempt_range}) and {@link scale} from `difficulty`.
     */
    protected override applyDefaultsToSelf(controlPointInfo: ControlPointInfo, difficulty: BeatmapDifficulty) {
        super.applyDefaultsToSelf(controlPointInfo, difficulty);
        this.timePreempt = BeatmapDifficulty.difficultyRangeInt(difficulty.approachRate, CatchHitObject.preempt_range);
        this.scale = RulesetExtensions.calculateScaleFromCircleSize(difficulty.circleSize);
    }

    /** Returns {@link HitWindows.empty}, since osu!catch evaluates catches spatially rather than by timing windows. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }
}