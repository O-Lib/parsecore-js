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

/** osu!standard Easy (`EZ`) mod, halving circle size, approach rate, drain rate, and overall difficulty. */
export class OsuModEasy extends ModEasy {
    public override description = "Larger circles, more forgiving HP drain, less accuracy required, and extra lives!";

    /** Halves circle size, approach rate, drain rate, and overall difficulty using {@link adjust_ratio}. */
    public override applyToDifficulty(difficulty: BeatmapDifficulty) {
        super.applyToDifficulty(difficulty);
        difficulty.overallDifficulty *= OsuModEasy.adjust_ratio;
    }

    public override get scoreMultiplier(): number {
        return 0.8;
    }
}