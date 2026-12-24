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

/** Difficulty breakdown produced for an osu!taiko beatmap under a specific set of mods. */
export class TaikoDifficultyAttributes extends DifficultyAttributes {
    /**
     * Creates a set of osu!taiko difficulty attributes.
     *
     * @param mods - Mods applied when computing these attributes.
     * @param starRating - Combined star rating for the beatmap.
     * @param maxCombo - Maximum achievable combo on the beatmap.
     * @param mechanicalDifficulty - Combined mechanical skill rating, equal to {@link colourDifficulty} plus {@link staminaDifficulty}.
     * @param rhythmDifficulty - Rhythm skill contribution to the star rating, reflecting timing intervals and rhythm changes.
     * @param readingDifficulty - Reading skill contribution to the star rating, accounting for scroll velocity and visual density.
     * @param colourDifficulty - Color skill contribution to the star rating, reflecting center/rim pattern complexity.
     * @param staminaDifficulty - Stamina skill contribution to the star rating, reflecting sustained tapping speed and strain.
     * @param monoStaminaFactor - Ratio of single-color stamina to overall stamina raised to the fifth power (`1` when overall stamina is zero).
     * @param consistencyFactor - Ratio of mean object strain to the top 5% average object strain, measuring how evenly difficulty is spread across the beatmap.
     * @param staminaTopStrains - Weighted count of top stamina strain peaks used for stamina length scaling.
     */
    constructor(
        mods: Mod[],
        starRating: number = 0,
        maxCombo: number = 0,
        public mechanicalDifficulty: number = 0,
        public rhythmDifficulty: number = 0,
        public readingDifficulty: number = 0,
        public colourDifficulty: number = 0,
        public staminaDifficulty: number = 0,
        public monoStaminaFactor: number = 0,
        public consistencyFactor: number = 0,
        public staminaTopStrains: number = 0
    ) {
        super(mods, starRating, maxCombo);
    }
}

/** Performance point (pp) breakdown and estimated timing precision for an osu!taiko score. */
export class TaikoPerformanceAttributes extends PerformanceAttributes {
    /**
     * Creates a set of osu!taiko performance attributes.
     *
     * @param pp - Total performance points awarded for the score.
     * @param difficulty - Performance points contributed by beatmap difficulty, rhythm, length, and mod bonuses.
     * @param accuracy - Performance points contributed by hit accuracy and estimated unstable rate.
     * @param estimatedUnstableRate - Estimated upper-bound unstable rate (`10 *` timing standard deviation in milliseconds) derived from the GREAT hit ratio and clock-adjusted GREAT window, or `undefined` when unavailable.
     */
    constructor(
        pp: number,
        public difficulty: number = 0,
        public accuracy: number = 0,
        public estimatedUnstableRate?: number
    ) {
        super(pp);
    }
}