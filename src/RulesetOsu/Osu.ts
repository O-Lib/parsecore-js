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
import type {IBeatmapProcessor} from "../Interfaces/IBeatmapProcessor";
import type {ILegacyRuleset} from "../Interfaces/ILegacyRuleset";
import type {ILegacyScoreSimulator} from "../Interfaces/ILegacyScoreSimulator";
import type {Beatmap} from "../Parse/Beatmap";
import {Ruleset} from "../Ruleset/Ruleset";
import {Vector2} from "../Utils/Vector2";
import {OsuBeatmapConverter, OsuBeatmapProcessor} from "./Beatmaps";
import {OsuLegacyScoreSimulator} from "./Score/OsuLegacyScoreSimulator";

/** Ruleset definition for osu!standard (legacy ruleset ID `0`). */
export class Osu extends Ruleset implements ILegacyRuleset {
    /** Standard playfield dimensions in osu!pixels (`512 x 384`). */
    public static BASE_SIZE = new Vector2(512, 384);

    public override get shortName(): string {
        return "osu";
    }

    public override get name(): string {
        return "osu!";
    }

    /** Legacy ruleset ID for osu!standard (`0`). */
    public get legacyID(): number {
        return 0;
    }

    /** Creates an {@link OsuLegacyScoreSimulator} for simulating classic osu!standard scores. */
    public createLegacyScoreSimulator(): ILegacyScoreSimulator {
        return new OsuLegacyScoreSimulator();
    }

    public override createBeatmapConverter(beatmap: Beatmap): IBeatmapConverter {
        return new OsuBeatmapConverter(beatmap);
    }

    public override createBeatmapProcessor(beatmap: Beatmap): IBeatmapProcessor | undefined {
        return new OsuBeatmapProcessor(beatmap);
    }
}
