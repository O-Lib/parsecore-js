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

import {BeatmapDifficulty, DifficultyRange} from "../../Parse/Sections/BeatmapDifficulty";
import {HitResult} from "../../Ruleset/Score/HitResult";
import {HitWindows} from "../../Ruleset/Score/HitWindows";
import {clamp, roundHalfEven} from "../../Utils/MathUtils";

/** osu!mania timing-window evaluator supporting modern, Classic (`CL`), and ScoreV2 (`SV2`) judgement formulas scaled by playback rate and difficulty mods. */
export class ManiaHitWindows extends HitWindows {
    /** Default OD `0` / `5` / `10` half-window range (`22.4` / `19.4` / `13.9` ms) for {@link HitResult.Perfect}. */
    public static readonly perfect_window_range = new DifficultyRange(22.4, 19.4, 13.9);

    private static readonly great_window_range = new DifficultyRange(64, 49, 34);
    private static readonly good_window_range = new DifficultyRange(97, 82, 67);
    private static readonly ok_window_range = new DifficultyRange(127, 112, 97);
    private static readonly meh_window_range = new DifficultyRange(151, 136, 121);
    private static readonly miss_window_range = new DifficultyRange(188, 173, 158);

    private _speedMultiplier: number = 1;
    private _difficultyMultiplier: number = 1;
    private _classicMod: boolean = false;
    private _scoreV2Mod: boolean = false;
    private _isConvert: boolean = false;
    private overallDifficulty: number = 0;
    private perfect: number = 0;
    private great: number = 0;
    private good: number = 0;
    private ok: number = 0;
    private meh: number = 0;
    private miss: number = 0;
    private update = false;

    /**
     * Playback rate multiplier applied to computed hit windows (defaults to `1`).
     * Assigning a value marks cached windows dirty for lazy recomputation on the next {@link windowFor} call.
     */
    public get speedMultiplier(): number {
        return this._speedMultiplier;
    }

    public set speedMultiplier(value: number) {
        this._speedMultiplier = value;
        this.update = true;
    }

    /**
     * Difficulty scaling divisor applied to computed hit windows (`1 / 1.4` for Easy, `1.4` for Hard Rock, `1` by default).
     * Assigning a value marks cached windows dirty for lazy recomputation.
     */
    public get difficultyMultiplier(): number {
        return this._difficultyMultiplier;
    }

    public set difficultyMultiplier(value: number) {
        this._difficultyMultiplier = value;
        this.update = true;
    }

    /**
     * Whether osu!stable Classic hit-window formulas are active (overridden when {@link scoreV2Mod} is also enabled).
     * Assigning a value marks cached windows dirty for lazy recomputation.
     */
    public get classicMod(): boolean {
        return this._classicMod;
    }

    public set classicMod(value: boolean) {
        this._classicMod = value;
        this.update = true;
    }

    /**
     * Whether ScoreV2 hit-window formulas are active, taking precedence over {@link classicMod}.
     * Assigning a value marks cached windows dirty for lazy recomputation.
     */
    public get scoreV2Mod(): boolean {
        return this._scoreV2Mod;
    }

    public set scoreV2Mod(value: boolean) {
        this._scoreV2Mod = value;
        this.update = true;
    }

    /**
     * Whether the beatmap was converted from another ruleset, which switches Classic mode to step-based Great/Good windows.
     * Assigning a value marks cached windows dirty for lazy recomputation.
     */
    public get isConvert(): boolean {
        return this._isConvert;
    }

    public set isConvert(value: boolean) {
        this._isConvert = value;
        this.update = true;
    }

    /**
     * Stores the beatmap's overall difficulty and defers window recalculation until {@link windowFor} is queried.
     *
     * @param difficulty - Beatmap overall difficulty (OD).
     */
    public override setDifficulty(difficulty: number): void {
        this.overallDifficulty = difficulty;
        this.update = true;
    }

    /**
     * Returns the half-window in milliseconds for `result`, recomputing cached windows first if any parameters changed.
     * Returns `0` for judgement tiers outside {@link HitResult.Perfect} through {@link HitResult.Miss}.
     *
     * @param result - Judgement tier to query.
     */
    public override windowFor(result: HitResult): number {
        if (this.update) {
            this.update = false;
            this.updateWindows();
        }

        switch (result) {
            case HitResult.Perfect:
                return this.perfect;

            case HitResult.Great:
                return this.great;

            case HitResult.Good:
                return this.good;

            case HitResult.Ok:
                return this.ok;

            case HitResult.Meh:
                return this.meh;

            case HitResult.Miss:
                return this.miss;

            default:
                return 0;
        }
    }

    /** Returns `true` only for {@link HitResult.Perfect}, {@link HitResult.Great}, {@link HitResult.Good}, {@link HitResult.Ok}, {@link HitResult.Meh}, and {@link HitResult.Miss}. */
    public override isHitResultAllowed(result: HitResult): boolean {
        switch (result) {
            case HitResult.Perfect:
            case HitResult.Great:
            case HitResult.Good:
            case HitResult.Ok:
            case HitResult.Meh:
            case HitResult.Miss:
                return true;

            default:
                return false;
        }
    }

    /**
     * Recomputes all six hit-window half-widths scaled by `speedMultiplier / difficultyMultiplier`,
     * flooring each scaled millisecond value and adding `0.5` ms to match osu!mania's integer window boundaries.
     */
    private updateWindows(): void {
        const totalMultiplier = this.speedMultiplier / this.difficultyMultiplier;

        if (this.classicMod && !this.scoreV2Mod) {
            this.perfect = Math.floor(16 * totalMultiplier) + 0.5;

            if (this._isConvert) {
                const great = (roundHalfEven(this.overallDifficulty) > 4 ? 34 : 47) * totalMultiplier;
                const good = (roundHalfEven(this.overallDifficulty) > 4 ? 67 : 77) * totalMultiplier;

                this.great = Math.floor(great) + 0.5;
                this.good = Math.floor(good) + 0.5;
                this.ok = Math.floor(97 * totalMultiplier) + 0.5;
                this.meh = Math.floor(121 * totalMultiplier) + 0.5;
                this.miss = Math.floor(158 * totalMultiplier) + 0.5;
            } else {
                const invertedOD = clamp(10 - this.overallDifficulty, 0, 10);

                this.great = Math.floor((34 + 3 * invertedOD) * totalMultiplier) + 0.5;
                this.good = Math.floor((67 + 3 * invertedOD) * totalMultiplier) + 0.5;
                this.ok = Math.floor((97 + 3 * invertedOD) * totalMultiplier) + 0.5;
                this.meh = Math.floor((121 + 3 * invertedOD) * totalMultiplier) + 0.5;
                this.miss = Math.floor((158 + 3 * invertedOD) * totalMultiplier) + 0.5;
            }
        } else {
            this.perfect = Math.floor(
                BeatmapDifficulty.difficultyRange(
                    this.overallDifficulty, ManiaHitWindows.perfect_window_range
                ) * totalMultiplier
            ) + 0.5;

            this.great = Math.floor(
                BeatmapDifficulty.difficultyRange(
                    this.overallDifficulty, ManiaHitWindows.great_window_range
                ) * totalMultiplier
            ) + 0.5;

            this.good = Math.floor(
                BeatmapDifficulty.difficultyRange(
                    this.overallDifficulty, ManiaHitWindows.good_window_range
                ) * totalMultiplier
            ) + 0.5;

            this.ok = Math.floor(
                BeatmapDifficulty.difficultyRange(
                    this.overallDifficulty, ManiaHitWindows.ok_window_range
                ) * totalMultiplier
            ) + 0.5;

            this.meh = Math.floor(
                BeatmapDifficulty.difficultyRange(
                    this.overallDifficulty, ManiaHitWindows.meh_window_range
                ) * totalMultiplier
            ) + 0.5;

            this.miss = Math.floor(
                BeatmapDifficulty.difficultyRange(
                    this.overallDifficulty, ManiaHitWindows.miss_window_range
                ) * totalMultiplier
            ) + 0.5;
        }
    }
}