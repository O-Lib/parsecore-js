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

import type {BeatmapDifficulty} from "../../Parse/Sections/BeatmapDifficulty";
import type {Mod} from "../../Ruleset/Mods/Mod";
import {ModDifficultyAdjust} from "../../Ruleset/Mods/ModDifficultyAdjust";
import {toF32} from "../../Utils/ConvertNumber";
import {clamp} from "../../Utils/MathUtils";

/** osu!taiko Difficulty Adjust mod, allowing direct overrides of drain rate, overall difficulty, and scroll speed. */
export class TaikoModDifficultyAdjust extends ModDifficultyAdjust {
    private _scrollSpeed?: number;

    /**
     * Custom scroll speed multiplier applied to `sliderMultiplier`, or `undefined` to keep the beatmap default.
     * Assigned numbers are narrowed to `float32` and clamped to `[0.25, 4]`.
     */
    public get scrollSpeed(): number | undefined {
        return this._scrollSpeed;
    }

    public set scrollSpeed(value: number | undefined) {
        this._scrollSpeed = value === undefined
            ? undefined
            : clamp(toF32(value), toF32(0.25), 4);
    }

    /** Fixed `0.5` score multiplier for osu!taiko. */
    public override get scoreMultiplier(): number {
        return 0.5;
    }

    /** Copies base difficulty overrides and {@link scrollSpeed} from another {@link TaikoModDifficultyAdjust} instance. */
    public override copyFrom(source: Mod) {
        super.copyFrom(source);
        this._scrollSpeed = (source as TaikoModDifficultyAdjust)._scrollSpeed;
    }

    /** Checks whether `other` matches this mod's base overrides and {@link scrollSpeed}. */
    public override equals(other: Mod): boolean {
        const da = other as TaikoModDifficultyAdjust;
        return super.equals(other) && this.scrollSpeed === da.scrollSpeed;
    }

    /** Applies base difficulty overrides and multiplies `difficulty.sliderMultiplier` by {@link scrollSpeed} when set. */
    public override applyToDifficulty(difficulty: BeatmapDifficulty) {
        super.applyToDifficulty(difficulty);

        if (this.scrollSpeed !== undefined)
            difficulty.sliderMultiplier *= this.scrollSpeed;
    }
}