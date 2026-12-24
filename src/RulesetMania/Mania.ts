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
import {ManiaBeatmapConverter} from "./Beatmaps";
import {ManiaLegacyScoreSimulator} from "./Score/ManiaLegacyScoreSimulator";

/** osu!mania ruleset definition (`legacyID = 3`), providing beatmap conversion, legacy score simulation, and mania base hit scoring. */
export class Mania extends Ruleset implements ILegacyRuleset {
    /** Maximum number of columns supported on a single playfield stage (`10`); larger key counts split into dual stages. */
    public static readonly max_stage_keys = 10;

    public override get shortName(): string {
        return "mania";
    }

    public override get name(): string {
        return "osu!mania";
    }

    /** Legacy osu! ruleset identifier for osu!mania (`3`). */
    public get legacyID(): number {
        return 3;
    }

    public override createBeatmapConverter(beatmap: Beatmap): IBeatmapConverter {
        return new ManiaBeatmapConverter(beatmap);
    }

    /** Creates an osu!mania legacy score simulator ({@link ManiaLegacyScoreSimulator}). */
    public createLegacyScoreSimulator(): ILegacyScoreSimulator {
        return new ManiaLegacyScoreSimulator();
    }

    /**
     * Returns the mania base score value for a {@link HitResult}, awarding `305` for {@link HitResult.Perfect}
     * and delegating all other judgement tiers to {@link Ruleset.getBaseScoreForResult}.
     *
     * @param hitResult - Judgement outcome to look up.
     */
    public static override getBaseScoreForResult(hitResult: HitResult): number {
        switch (hitResult) {
            case HitResult.Perfect:
                return 305;
        }

        return Ruleset.getBaseScoreForResult(hitResult);
    }
}
