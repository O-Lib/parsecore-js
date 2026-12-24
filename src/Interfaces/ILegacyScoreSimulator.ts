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

import type {Beatmap} from "../Parse/Beatmap";
import type {Mod} from "../Ruleset/Mods/Mod";
import type {LegacyBeatmapConversionDifficultyInfo, LegacyScoreAttributes} from "../Ruleset/Score/Legacy";
import type {WorkingBeatmap} from "../Ruleset/WorkingBeatmap";

/** Simulates legacy osu! scoring attributes and mod score multipliers for a ruleset. */
export interface ILegacyScoreSimulator {
    /**
     * Simulates a full play on a beatmap to compute maximum legacy accuracy, combo, and bonus score components.
     *
     * @param workingBeatmap - Working beatmap providing source metadata and base state.
     * @param playableBeatmap - Converted, mod-applied beatmap to simulate.
     */
    simulate(
        workingBeatmap: WorkingBeatmap,
        playableBeatmap: Beatmap,
    ): LegacyScoreAttributes;

    /**
     * Calculates the combined legacy score multiplier for a set of active mods.
     *
     * @param mods - Active mods applied to the play.
     * @param difficulty - Pre-conversion difficulty metrics used by ruleset-specific multiplier formulas.
     */
    getLegacyScoreMultiplier(
        mods: Mod[],
        difficulty: LegacyBeatmapConversionDifficultyInfo,
    ): number;
}
