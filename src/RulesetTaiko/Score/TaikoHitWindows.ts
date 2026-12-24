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

/** Timing windows for osu!taiko judgements, supporting {@link HitResult.Great}, {@link HitResult.Ok}, and {@link HitResult.Miss}. */
export class TaikoHitWindows extends HitWindows {
    /** GREAT half-window range across OD `0` / `5` / `10` (`50` / `35` / `20` ms before flooring and `-0.5` ms adjustment). */
    public static readonly great_window_range = new DifficultyRange(50, 35, 20)
    /** OK half-window range across OD `0` / `5` / `10` (`120` / `80` / `50` ms before flooring and `-0.5` ms adjustment). */
    public static readonly ok_window_range = new DifficultyRange(120, 80, 50)
    /** MISS half-window range across OD `0` / `5` / `10` (`135` / `95` / `70` ms before flooring and `-0.5` ms adjustment). */
    public static readonly miss_window_range = new DifficultyRange(135, 95, 70)

    private great: number = 0
    private ok: number = 0
    private miss: number = 0

    /** Allows only {@link HitResult.Great}, {@link HitResult.Ok}, and {@link HitResult.Miss}. */
    public override isHitResultAllowed(result: HitResult): boolean {
        switch (result) {
            case HitResult.Great:
            case HitResult.Ok:
            case HitResult.Miss:
                return true

            default:
                return false
        }
    }

    /**
     * Recomputes GREAT, OK, and MISS half-windows in milliseconds for the given overall difficulty,
     * applying `Math.floor(...) - 0.5` to match legacy osu!taiko integer-millisecond judgement boundaries.
     *
     * @param difficulty - Beatmap overall difficulty value.
     */
    public override setDifficulty(difficulty: number) {
        this.great = Math.floor(BeatmapDifficulty.difficultyRange(difficulty, TaikoHitWindows.great_window_range)) - 0.5
        this.ok = Math.floor(BeatmapDifficulty.difficultyRange(difficulty, TaikoHitWindows.ok_window_range)) - 0.5
        this.miss = Math.floor(BeatmapDifficulty.difficultyRange(difficulty, TaikoHitWindows.miss_window_range)) - 0.5
    }

    /** Returns the half-window in milliseconds for {@link HitResult.Great}, {@link HitResult.Ok}, or {@link HitResult.Miss}, or `0` for unsupported results. */
    public override windowFor(result: HitResult): number {
        switch (result) {
            case HitResult.Great:
                return this.great

            case HitResult.Ok:
                return this.ok

            case HitResult.Miss:
                return this.miss

            default:
                return 0
        }
    }
}