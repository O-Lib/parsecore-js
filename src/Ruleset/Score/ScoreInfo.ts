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

import type {BeatmapInfo} from "../../Parse/Sections/BeatmapInfo";
import type {Mod} from "../Mods/Mod";
import type {HitResult} from "./HitResult";

/** Score summary passed to a {@link PerformanceCalculator}, containing beatmap metadata, active mods, combo, accuracy, and judgement counts. */
export class ScoreInfo {

    /**
     * Creates a score info record for performance calculation.
     *
     * @param beatmapInfo - Metadata of the beatmap the score was set on.
     * @param mods - Mods active during the play.
     * @param maxCombo - Highest combo reached in the play.
     * @param accuracy - Achieved accuracy in `[0, 1]` (defaults to `1`).
     * @param legacyTotalScore - Optional legacy osu!stable total score, when available.
     * @param statistics - Map of {@link HitResult} outcomes to their occurrence counts.
     */
    constructor(
        public beatmapInfo: BeatmapInfo,
        public mods: Mod[],
        public maxCombo: number,
        public accuracy: number = 1,
        public legacyTotalScore?: number,
        public statistics: Map<HitResult, number> = new Map()
    ) {
    }
}