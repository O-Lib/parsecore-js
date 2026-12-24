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

/** Timing hit windows for osu!standard hit circles and slider heads, mapping overall difficulty (OD) to Great (300), Ok (100), Meh (50), and Miss half-windows. */
export class OsuHitWindows extends HitWindows {
    private _great: number = 0;
    private _ok: number = 0;
    private _meh: number = 0;

    /** Difficulty range mapping OD `0 / 5 / 10` to the {@link HitResult.Great} half-window (`80 / 50 / 20` ms before `-0.5` ms truncation). */
    public static readonly great_window_range = new DifficultyRange(80, 50, 20);
    /** Difficulty range mapping OD `0 / 5 / 10` to the {@link HitResult.Ok} half-window (`140 / 100 / 60` ms before `-0.5` ms truncation). */
    public static readonly ok_window_range = new DifficultyRange(140, 100, 60);
    /** Difficulty range mapping OD `0 / 5 / 10` to the {@link HitResult.Meh} half-window (`200 / 150 / 100` ms before `-0.5` ms truncation). */
    public static readonly meh_window_range = new DifficultyRange(200, 150, 100);
    /** Fixed {@link HitResult.Miss} half-window across all OD values, in milliseconds (`400`). */
    public static readonly miss_window = 400;

    /** Returns `true` only for {@link HitResult.Great}, {@link HitResult.Ok}, {@link HitResult.Meh}, and {@link HitResult.Miss}. */
    public override isHitResultAllowed(result: HitResult): boolean {
        switch (result) {
            case HitResult.Great:
            case HitResult.Ok:
            case HitResult.Meh:
            case HitResult.Miss:
                return true;

            default:
                return false;
        }
    }

    /**
     * Updates the `Great`, `Ok`, and `Meh` half-windows from overall difficulty,
     * applying `Math.floor(value) - 0.5` to match osu!'s discrete millisecond hit timing.
     *
     * @param difficulty - Beatmap overall difficulty (OD).
     */
    public override setDifficulty(difficulty: number) {
        this._great = Math.floor(BeatmapDifficulty.difficultyRange(difficulty, OsuHitWindows.great_window_range)) - 0.5;
        this._ok = Math.floor(BeatmapDifficulty.difficultyRange(difficulty, OsuHitWindows.ok_window_range)) - 0.5;
        this._meh = Math.floor(BeatmapDifficulty.difficultyRange(difficulty, OsuHitWindows.meh_window_range)) - 0.5;
    }

    /** Returns the half-window in milliseconds for `Great`, `Ok`, `Meh`, or `Miss`, or `0` for unsupported results. */
    public override windowFor(result: HitResult): number {
        switch (result) {
            case HitResult.Great:
                return this._great;

            case HitResult.Ok:
                return this._ok;

            case HitResult.Meh:
                return this._meh;

            case HitResult.Miss:
                return OsuHitWindows.miss_window;

            default:
                return 0;
        }
    }
}