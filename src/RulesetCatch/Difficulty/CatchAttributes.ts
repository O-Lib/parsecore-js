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

import {DifficultyAttributes, PerformanceAttributes} from "../../Ruleset/Difficulty/Attributes";
import type {Mod} from "../../Ruleset/Mods/Mod";

/** Difficulty calculation attributes produced for an osu!catch beatmap. */
export class CatchDifficultyAttributes extends DifficultyAttributes {
    /**
     * Creates a set of osu!catch difficulty attributes.
     *
     * @param mods - Mods active during difficulty calculation.
     * @param starRating - Computed osu!catch star rating.
     * @param maxCombo - Maximum achievable combo on the beatmap.
     */
    constructor(
        mods: Mod[],
        starRating: number = 0,
        maxCombo: number = 0
    ) {
        super(mods, starRating, maxCombo);
    }
}

/** Performance point (pp) calculation attributes produced for an osu!catch score. */
export class CatchPerformanceAttributes extends PerformanceAttributes {
}