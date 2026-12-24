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

import type {IBeatmapConverter} from "../Interfaces/IBeatmapConverter";
import type {ILegacyRuleset} from "../Interfaces/ILegacyRuleset";
import type {ILegacyScoreSimulator} from "../Interfaces/ILegacyScoreSimulator";
import type {Beatmap} from "../Parse/Beatmap";
import {Ruleset} from "../Ruleset/Ruleset";
import {HitResult} from "../Ruleset/Score/HitResult";
import {TaikoBeatmapConverter} from "./Beatmaps";
import {TaikoLegacyScoreSimulator} from "./Score/TaikoLegacyScoreSimulator";

/** osu!taiko ruleset definition, providing beatmap conversion, legacy score simulation, and mode-specific base scoring. */
export class Taiko extends Ruleset implements ILegacyRuleset {
    public override get shortName(): string {
        return "taiko";
    }

    public override get name(): string {
        return "osu!taiko";
    }

    /** Legacy ruleset ID for osu!taiko (`1`). */
    public get legacyID(): number {
        return 1;
    }

    /** Creates a {@link TaikoBeatmapConverter} bound to this ruleset instance. */
    public override createBeatmapConverter(beatmap: Beatmap): IBeatmapConverter {
        return new TaikoBeatmapConverter(beatmap, this);
    }

    /** Creates a {@link TaikoLegacyScoreSimulator} for simulating classic osu!taiko scores. */
    public createLegacyScoreSimulator(): ILegacyScoreSimulator {
        return new TaikoLegacyScoreSimulator();
    }

    /**
     * Returns the base score value for a {@link HitResult} in osu!taiko,
     * awarding `150` for {@link HitResult.Ok} and delegating all other results to {@link Ruleset.getBaseScoreForResult}.
     *
     * @param hitResult - Judgement outcome to look up.
     */
    public static override getBaseScoreForResult(hitResult: HitResult): number {
        switch (hitResult) {
            case HitResult.Ok:
                return 150;
        }

        return Ruleset.getBaseScoreForResult(hitResult);
    }
}
