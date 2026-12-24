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

import type {IApplicableToBeatmapProcessor} from "../../Interfaces/IApplicableToBeatmapProcessor";
import type {IBeatmapProcessor} from "../../Interfaces/IBeatmapProcessor";
import type {BeatmapDifficulty} from "../../Parse/Sections/BeatmapDifficulty";
import type {Mod} from "../../Ruleset/Mods/Mod";
import {ModDifficultyAdjust} from "../../Ruleset/Mods/ModDifficultyAdjust";
import {toF32} from "../../Utils/ConvertNumber";
import {clamp} from "../../Utils/MathUtils";
import type {CatchBeatmapProcessor} from "../Beatmaps";

/** osu!catch Difficulty Adjust (`DA`) mod, extending {@link ModDifficultyAdjust} with {@link circleSize}, {@link approachRate}, and {@link hardRockOffsets} overrides. */
export class CatchModDifficultyAdjust extends ModDifficultyAdjust implements IApplicableToBeatmapProcessor {
    private _circleSize?: number;
    private _approachRate?: number;

    /** Whether to enable Hard Rock horizontal fruit offsets during beatmap processing. */
    public hardRockOffsets: boolean = false;

    /**
     * Custom circle size override, or `undefined` to keep the beatmap's original value.
     * Assigned numbers are narrowed to `float32` and clamped to `[0, 11]`.
     */
    public get circleSize(): number | undefined {
        return this._circleSize;
    }

    public set circleSize(value: number | undefined) {
        this._circleSize = value === undefined
            ? undefined
            : clamp(toF32(value), 0, 11);
    }

    /**
     * Custom approach rate override, or `undefined` to keep the beatmap's original value.
     * Assigned numbers are narrowed to `float32` and clamped to `[0, 11]`.
     */
    public get approachRate(): number | undefined {
        return this._approachRate;
    }

    public set approachRate(value: number | undefined) {
        this._approachRate = value === undefined
            ? undefined
            : clamp(toF32(value), 0, 11);
    }

    public override get scoreMultiplier(): number {
        return 0.5;
    }

    /**
     * Propagates {@link hardRockOffsets} onto a {@link CatchBeatmapProcessor} before post-processing runs.
     *
     * @param beatmapProcessor - Beatmap processor instance (expected to be a {@link CatchBeatmapProcessor}).
     */
    public applyToBeatmapProcessor(beatmapProcessor: IBeatmapProcessor) {
        const processor = beatmapProcessor as CatchBeatmapProcessor;
        processor.hardRockOffsets = this.hardRockOffsets;
    }

    /** Copies base difficulty overrides along with {@link circleSize}, {@link approachRate}, and {@link hardRockOffsets} from `source`. */
    public override copyFrom(source: Mod) {
        super.copyFrom(source);
        const da = source as CatchModDifficultyAdjust;
        this._circleSize = da._circleSize;
        this._approachRate = da._approachRate;
        this.hardRockOffsets = da.hardRockOffsets;
    }

    /** Checks whether `other` matches this mod's base overrides as well as {@link circleSize}, {@link approachRate}, and {@link hardRockOffsets}. */
    public override equals(other: Mod): boolean {
        const da = other as CatchModDifficultyAdjust;
        return super.equals(other)
            && this.circleSize === da.circleSize
            && this.approachRate === da.approachRate
            && this.hardRockOffsets === da.hardRockOffsets;
    }

    /** Applies base difficulty overrides and overwrites `difficulty.circleSize` and `difficulty.approachRate` when configured. */
    public override applyToDifficulty(difficulty: BeatmapDifficulty) {
        super.applyToDifficulty(difficulty);

        if (this.circleSize !== undefined)
            difficulty.circleSize = this.circleSize;

        if (this.approachRate !== undefined)
            difficulty.approachRate = this.approachRate;
    }
}