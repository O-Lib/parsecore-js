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

import type {ILegacyScoreSimulator} from "../../Interfaces/ILegacyScoreSimulator";
import type {Mod} from "../../Ruleset/Mods/Mod";
import {ModScoreV2} from "../../Ruleset/Mods/ModScoreV2";
import {type LegacyBeatmapConversionDifficultyInfo, LegacyScoreAttributes} from "../../Ruleset/Score/Legacy";
import {ManiaBeatmapConverter} from "../Beatmaps";
import {Mania} from "../Mania";
import {ManiaModDaycore} from "../Mods/ManiaModDaycore";
import {ManiaModEasy} from "../Mods/ManiaModEasy";
import {ManiaModHalfTime} from "../Mods/ManiaModHalfTime";
import {ManiaModNoFail} from "../Mods/ManiaModNoFail";

/** Legacy osu!mania score simulator providing fixed 1,000,000 accuracy-score capacity and legacy mod/key-count score multipliers. */
export class ManiaLegacyScoreSimulator implements ILegacyScoreSimulator {
    /** Returns baseline {@link LegacyScoreAttributes} with `accuracyScore = 1000000` and `bonusScoreRatio = 0`. */
    public simulate(): LegacyScoreAttributes {
        return new LegacyScoreAttributes(
            undefined,
            1000000,
            undefined,
            undefined,
            0
        )
    }

    /**
     * Computes the legacy osu!mania score multiplier for a mod combination and beatmap difficulty.
     * Applies `0.5x` per Easy, Half Time, Daycore, or non-ScoreV2 No Fail mod, and scales converted beatmaps when key mods change the column count (`0.9x` when increased, `0.9 - 0.04 * delta` when decreased).
     *
     * @param mods - Active mods to evaluate.
     * @param difficulty - Source beatmap conversion difficulty metadata.
     */
    public getLegacyScoreMultiplier(mods: Mod[], difficulty: LegacyBeatmapConversionDifficultyInfo): number {
        const scoreV2 = mods.some(m => m instanceof ModScoreV2)

        let multiplier = 1
        for (const mod of mods) {
            if (mod instanceof ManiaModNoFail)
                multiplier *= scoreV2 ? 1 : 0.5

            else if (
                mod instanceof ManiaModEasy
                || mod instanceof ManiaModHalfTime
                || mod instanceof ManiaModDaycore
            )
                multiplier *= 0.5
        }

        if (new Mania().rulesetInfo.equals(difficulty.sourceRuleset))
            return multiplier

        const originalColumns = ManiaBeatmapConverter.getColumnCount(difficulty)
        const actualColumns = ManiaBeatmapConverter.getColumnCount(difficulty, mods)

        if (actualColumns > originalColumns)
            multiplier *= 0.9
        else if (actualColumns < originalColumns)
            multiplier *= 0.9 - 0.04 * (originalColumns - actualColumns)

        return multiplier
    }
}