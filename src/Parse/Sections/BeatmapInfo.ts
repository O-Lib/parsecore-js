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

import {inspect} from "node:util";
import {RulesetInfo} from "../../Ruleset/RulesetInfo";
import {toInt} from "../../Utils/ConvertNumber";
import {BeatmapDifficulty} from "./BeatmapDifficulty";
import {BeatmapMetadata} from "./BeatmapMetadata";

/** Container holding a beatmap's ruleset, difficulty settings, metadata, and identifiers. */
export class BeatmapInfo {
    private _beatDivisor: number = 4;

    /** Ruleset this beatmap is designed for. */
    public ruleset: RulesetInfo;
    /** Base difficulty parameters for this beatmap. */
    public difficulty: BeatmapDifficulty;
    /** Descriptive song, creator, and asset metadata. */
    public metadata: BeatmapMetadata;
    /** Name of this beatmap difficulty (the `Version` field in `.osu` files). */
    public difficultyName = "";
    /** Online beatmap ID, or `-1` when unassigned. */
    public id = -1;
    /** Online beatmapset ID, or `-1` when unassigned. */
    public setID = -1;

    /**
     * Creates a beatmap info record, using default osu!standard ruleset, default difficulty,
     * and empty metadata for any omitted arguments.
     *
     * @param ruleset - Target ruleset info; defaults to an osu!standard placeholder (`ID = 0`).
     * @param difficulty - Difficulty settings; defaults to a new {@link BeatmapDifficulty}.
     * @param metadata - Beatmap metadata; defaults to a new {@link BeatmapMetadata}.
     */
    constructor(
        ruleset?: RulesetInfo,
        difficulty?: BeatmapDifficulty,
        metadata?: BeatmapMetadata,
    ) {
        this.ruleset = ruleset ?? new RulesetInfo("osu", "no ruleset name", 0);
        this.difficulty = difficulty ?? new BeatmapDifficulty();
        this.metadata = metadata ?? new BeatmapMetadata();
    }

    /**
     * Editor beat snap divisor dividing each beat into `1 / beatDivisor` steps.
     * Assigning a new value truncates it to a 32-bit integer via `toInt`.
     */
    public get beatDivisor(): number {
        return this._beatDivisor;
    }

    public set beatDivisor(value) {
        this._beatDivisor = toInt(value);
    }

    /** Creates a deep copy of this beatmap info, cloning its ruleset, difficulty, and metadata. */
    public clone(): BeatmapInfo {
        const cloned = new BeatmapInfo(this.ruleset.clone(), this.difficulty.clone(), this.metadata.clone());
        cloned.difficultyName = this.difficultyName;
        cloned.id = this.id;
        cloned.setID = this.setID;
        cloned.beatDivisor = this.beatDivisor;

        return cloned;
    }

    [inspect.custom](): string {
        return `${inspect(this.metadata)} [${this.difficultyName}]`.trim();
    }
}
