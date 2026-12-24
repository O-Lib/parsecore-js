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
import {isHasLegacyRuleset} from "../Interfaces/ILegacyRuleset";
import type {Beatmap} from "../Parse/Beatmap";
import {RulesetInfo} from "./RulesetInfo";
import {HitResult} from "./Score/HitResult";

/** Base class representing an osu! game mode (ruleset) and its beatmap conversion, processing, and scoring helpers. */
export abstract class Ruleset {
    /** Metadata descriptor built from {@link shortName}, {@link name}, and optional legacy ruleset ID. */
    public readonly rulesetInfo: RulesetInfo;

    /** Initializes {@link rulesetInfo} from this ruleset's identifiers and legacy ID (`-1` when not a legacy ruleset). */
    constructor() {
        this.rulesetInfo = new RulesetInfo(
            this.shortName,
            this.name,
            isHasLegacyRuleset(this) ? this.legacyID : -1
        );
    }

    /** Stable lowercase identifier for this ruleset (such as `"osu"`, `"taiko"`, `"fruits"`, or `"mania"`). */
    public get shortName(): string {
        return "";
    }

    /** Human-readable display name of this ruleset. */
    public get name(): string {
        return "";
    }

    /**
     * Creates a converter that transforms a beatmap into hit objects native to this ruleset.
     *
     * @param beatmap - Source beatmap to convert.
     */
    public abstract createBeatmapConverter(beatmap: Beatmap): IBeatmapConverter;

    /**
     * Creates an optional processor to run pre- and post-processing passes on a converted beatmap.
     * Returns `undefined` when the ruleset requires no additional processing.
     *
     * @param _beatmap - Converted beatmap to process.
     */
    public createBeatmapProcessor(_beatmap: Beatmap): IBeatmapProcessor | undefined {
        return undefined;
    }

    /**
     * Returns the base score value awarded for a {@link HitResult} before combo or mod scaling.
     *
     * @param hitResult - Judgement outcome to look up.
     * @returns Base score points (`10` to `300`), or `0` for misses and non-scoring results.
     */
    public static getBaseScoreForResult(hitResult: HitResult): number {
        switch (hitResult) {
            case HitResult.SmallTickHit:
            case HitResult.SmallBonus:
                return 10;

            case HitResult.LargeTickHit:
                return 30;

            case HitResult.SliderTailHit:
                return 150;

            case HitResult.Meh:
            case HitResult.LargeBonus:
                return 50;

            case HitResult.Ok:
                return 100;

            case HitResult.Good:
                return 200;

            case HitResult.Great:
            case HitResult.Perfect:
                return 300;

            default:
                return 0;
        }
    }
}
