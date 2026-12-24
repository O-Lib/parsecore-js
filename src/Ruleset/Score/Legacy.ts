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

import {isHasDuration} from "../../Interfaces/HitObjects/HasDuration";
import type {Beatmap} from "../../Parse/Beatmap";
import {toF32} from "../../Utils/ConvertNumber";
import {RulesetInfo} from "../RulesetInfo";

/** Score components produced by simulating a beatmap under osu!stable's legacy scoring system. */
export class LegacyScoreAttributes {
    /**
     * Creates a set of simulated legacy score attributes.
     *
     * @param accuracyScore - Maximum score achievable from judgement accuracy.
     * @param comboScore - Maximum score achievable from combo scaling.
     * @param bonusScoreRatio - Ratio scaling bonus score contribution.
     * @param bonusScore - Maximum bonus score achievable (for example, from spinners or drumrolls).
     * @param maxCombo - Maximum combo observed during legacy simulation.
     */
    constructor(
        public accuracyScore: number = 0,
        public comboScore: number = 0,
        public bonusScoreRatio: number = 0,
        public bonusScore: number = 0,
        public maxCombo: number = 0,
    ) {
    }
}

/** Snapshot of pre-conversion beatmap difficulty settings and object counts used to compute legacy score multipliers. */
export class LegacyBeatmapConversionDifficultyInfo {
    private _drainRate: number = 0;
    private _circleSize: number = 0;
    private _overallDifficulty: number = 0;
    private _approachRate: number = 0;

    /** Original ruleset of the beatmap prior to any conversion. */
    public sourceRuleset: RulesetInfo = new RulesetInfo();
    /** Number of source hit objects with a duration (such as sliders, spinners, or holds). */
    public endTimeObjectCount: number = 0;
    /** Total number of hit objects in the source beatmap. */
    public totalObjectCount: number = 0;

    /** Health drain rate (HP), narrowed to a 32-bit float (`float32`) when assigned. */
    public get drainRate(): number {
        return this._drainRate;
    }

    public set drainRate(value: number) {
        this._drainRate = toF32(value);
    }

    /** Circle size (CS), narrowed to a 32-bit float (`float32`) when assigned. */
    public get circleSize(): number {
        return this._circleSize;
    }

    public set circleSize(value: number) {
        this._circleSize = toF32(value);
    }

    /** Overall difficulty (OD), narrowed to a 32-bit float (`float32`) when assigned. */
    public get overallDifficulty(): number {
        return this._overallDifficulty;
    }

    public set overallDifficulty(value: number) {
        this._overallDifficulty = toF32(value);
    }

    /** Approach rate (AR), narrowed to a 32-bit float (`float32`) when assigned. */
    public get approachRate(): number {
        return this._approachRate;
    }

    public set approachRate(value: number) {
        this._approachRate = toF32(value);
    }

    /**
     * Extracts legacy difficulty settings and object counts from a beatmap.
     *
     * @param beatmap - Source beatmap to inspect.
     */
    public static fromBeatmap(beatmap: Beatmap): LegacyBeatmapConversionDifficultyInfo {
        const difficulty = beatmap.difficulty;

        const cloned = new LegacyBeatmapConversionDifficultyInfo();
        cloned.sourceRuleset = beatmap.beatmapInfo.ruleset;
        cloned.drainRate = difficulty.drainRate;
        cloned.circleSize = difficulty.circleSize;
        cloned.overallDifficulty = difficulty.overallDifficulty;
        cloned.approachRate = difficulty.approachRate;
        cloned.endTimeObjectCount = beatmap.hitObjects.filter(h => isHasDuration(h)).length;
        cloned.totalObjectCount = beatmap.hitObjects.length;

        return cloned;
    }
}