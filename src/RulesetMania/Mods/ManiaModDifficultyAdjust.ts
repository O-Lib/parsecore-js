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

import {ModDifficultyAdjust} from "../../Ruleset/Mods/ModDifficultyAdjust";
import {toF32} from "../../Utils/ConvertNumber";
import {clamp} from "../../Utils/MathUtils";

/** osu!mania Difficulty Adjust (`DA`) mod allowing extended overall difficulty overrides and applying a `0.5x` score multiplier. */
export class ManiaModDifficultyAdjust extends ModDifficultyAdjust {
    /**
     * Custom overall difficulty override, or `undefined` to keep the beatmap's original value.
     * Assigned numbers are narrowed to `float32` and clamped to `[-15, 15]`, wider than the base `[0, 11]` range.
     */
    public override get overallDifficulty(): number | undefined {
        return super.overallDifficulty;
    }

    public override set overallDifficulty(value: number | undefined) {
        this._overallDifficulty = value === undefined
            ? undefined
            : clamp(toF32(value), -15, 15);
    }

    /** Fixed `0.5x` score multiplier for osu!mania Difficulty Adjust. */
    public override get scoreMultiplier(): number {
        return 0.5;
    }
}