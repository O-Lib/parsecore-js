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

import type {BeatmapDifficulty} from "../../Parse/Sections/BeatmapDifficulty";
import type {Mod} from "../../Ruleset/Mods/Mod";
import {ModDifficultyAdjust} from "../../Ruleset/Mods/ModDifficultyAdjust";
import {toF32} from "../../Utils/ConvertNumber";
import {clamp} from "../../Utils/MathUtils";

/** osu!standard Difficulty Adjust (`DA`) mod, extending {@link ModDifficultyAdjust} with circle size and approach rate overrides. */
export class OsuModDifficultyAdjust extends ModDifficultyAdjust {
    private _circleSize?: number;
    private _approachRate?: number;

    /**
     * Creates an osu!standard Difficulty Adjust mod bound to a beatmap's base difficulty for score multiplier calculation.
     *
     * @param beatmapDifficulty - Reference difficulty settings used to measure how far overrides deviate from the original beatmap.
     */
    constructor(
        private beatmapDifficulty: BeatmapDifficulty
    ) {
        super();
    }

    /**
     * Custom circle size override, or `undefined` to keep the beatmap's original value.
     * Assigned numbers are narrowed to `float32` and clamped to `[0, 11]`.
     */
    public get circleSize(): number | undefined {
        return this._circleSize;
    }

    public set circleSize(value: number | undefined) {
        this._circleSize = value === undefined
            ? undefined
            : clamp(toF32(value), 0, 11);
    }

    /**
     * Custom approach rate override, or `undefined` to keep the beatmap's original value.
     * Assigned numbers are narrowed to `float32` and clamped to `[-10, 11]`.
     */
    public get approachRate(): number | undefined {
        return this._approachRate;
    }

    public set approachRate(value: number | undefined) {
        this._approachRate = value === undefined
            ? undefined
            : clamp(toF32(value), -10, 11);
    }

    /** Copies difficulty overrides and the reference beatmap difficulty from another {@link OsuModDifficultyAdjust} instance. */
    public override copyFrom(source: Mod) {
        super.copyFrom(source);
        const da = source as OsuModDifficultyAdjust;
        this.beatmapDifficulty = da.beatmapDifficulty;
        this._circleSize = da._circleSize;
        this._approachRate = da._approachRate;
    }

    /** Checks whether `other` is an {@link OsuModDifficultyAdjust} instance with matching difficulty overrides, including {@link circleSize} and {@link approachRate}. */
    public override equals(other: Mod): boolean {
        const da = other as OsuModDifficultyAdjust;
        return super.equals(other) && this.circleSize === da.circleSize && this.approachRate === da.approachRate;
    }

    /** Instantiates a fresh {@link OsuModDifficultyAdjust} bound to the same reference beatmap difficulty. */
    public override createMod(): Mod {
        return new OsuModDifficultyAdjust(this.beatmapDifficulty);
    }

    /**
     * Score multiplier penalized by how far each overridden difficulty attribute deviates from the reference beatmap.
     * Each attribute (CS, HP, OD, AR) reduces its factor by `0.5` per unit of difference (floored at `0.1`), and the combined product is floored at `0.1`.
     */
    public override get scoreMultiplier(): number {
        const selectedCircleSize = this.circleSize ?? this.beatmapDifficulty.circleSize;
        const selectedDrainRate = this.drainRate ?? this.beatmapDifficulty.drainRate;
        const selectedOverallDifficulty = this.overallDifficulty ?? this.beatmapDifficulty.overallDifficulty;
        const selectedApproachRate = this.approachRate ?? this.beatmapDifficulty.approachRate;

        const csDifference = Math.abs(selectedCircleSize - this.beatmapDifficulty.circleSize);
        const hpDifference = Math.abs(selectedDrainRate - this.beatmapDifficulty.drainRate);
        const odDifference = Math.abs(selectedOverallDifficulty - this.beatmapDifficulty.overallDifficulty);
        const arDifference = Math.abs(selectedApproachRate - this.beatmapDifficulty.approachRate);

        const csMultiplier = Math.max(0.1, 1 - csDifference * 0.5);
        const hpMultiplier = Math.max(0.1, 1 - hpDifference * 0.5);
        const odMultiplier = Math.max(0.1, 1 - odDifference * 0.5);
        const arMultiplier = Math.max(0.1, 1 - arDifference * 0.5);

        return Math.max(0.1, csMultiplier * hpMultiplier * odMultiplier * arMultiplier);
    }

    /** Applies {@link drainRate}, {@link overallDifficulty}, {@link circleSize}, and {@link approachRate} overrides to `difficulty` when defined. */
    public override applyToDifficulty(difficulty: BeatmapDifficulty) {
        super.applyToDifficulty(difficulty);

        if (this.circleSize !== undefined)
            difficulty.circleSize = this.circleSize;

        if (this.approachRate !== undefined)
            difficulty.approachRate = this.approachRate;
    }
}