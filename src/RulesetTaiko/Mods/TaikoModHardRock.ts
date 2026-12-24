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
import {ModHardRock} from "../../Ruleset/Mods/ModHardRock";

/** osu!taiko Hard Rock mod, increasing overall difficulty, drain rate, and scroll speed. */
export class TaikoModHardRock extends ModHardRock {
    private readonly slider_multiplier = 1.4 * 4 / 3;

    /** Fixed `1.06` score multiplier for osu!taiko. */
    public override get scoreMultiplier(): number {
        return 1.06;
    }

    /** Applies base Hard Rock adjustments, scales `overallDifficulty` by {@link adjust_ratio} (capped at `10`), and scales `sliderMultiplier` by `1.4 * 4 / 3`. */
    public override applyToDifficulty(difficulty: BeatmapDifficulty) {
        super.applyToDifficulty(difficulty);

        difficulty.overallDifficulty = Math.min(difficulty.overallDifficulty * TaikoModHardRock.adjust_ratio, 10);
        difficulty.sliderMultiplier *= this.slider_multiplier;
    }
}