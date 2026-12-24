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
import {ModEasy} from "../../Ruleset/Mods/ModEasy";

/** osu!taiko Easy mod, reducing overall difficulty, scroll speed, and drain rate. */
export class TaikoModEasy extends ModEasy {
    private readonly slider_multiplier = 0.8;

    public override description = "Beats move slower, and less accuracy required!";

    /** Fixed `0.5` score multiplier for osu!taiko. */
    public override get scoreMultiplier(): number {
        return 0.5;
    }

    /** Applies base Easy adjustments, halves `overallDifficulty`, and scales `sliderMultiplier` by `0.8`. */
    public override applyToDifficulty(difficulty: BeatmapDifficulty) {
        super.applyToDifficulty(difficulty);

        difficulty.overallDifficulty *= TaikoModEasy.adjust_ratio;
        difficulty.sliderMultiplier *= this.slider_multiplier;
    }
}