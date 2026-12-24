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
import {HitResult} from "./HitResult";

/** Base timing-window mapper converting overall difficulty (OD) into per-{@link HitResult} half-windows and resolving hit offsets to judgements. */
export abstract class HitWindows {
    private static _empty?: HitWindows;

    /** Returns a shared {@link HitWindows} instance whose timing window is always `0` ms for every result. */
    public static empty(): HitWindows {
        HitWindows._empty ??= new EmptyHitWindows();
        return HitWindows._empty;
    }

    /**
     * Checks whether a given {@link HitResult} can be awarded by this hit window configuration.
     * Returns `true` for all results by default; rulesets override this to disable unused judgement tiers.
     *
     * @param _result - Judgement tier to check.
     */
    public isHitResultAllowed(_result: HitResult): boolean {
        return true;
    }

    /**
     * Recomputes timing windows for the specified overall difficulty (OD) value.
     *
     * @param difficulty - Beatmap overall difficulty (typically in `[0, 10]`, may exceed bounds with mods).
     */
    public abstract setDifficulty(difficulty: number): void;

    /**
     * Returns the half-window (maximum absolute offset from target time) for a judgement tier, in milliseconds.
     *
     * @param result - Judgement tier to query.
     */
    public abstract windowFor(result: HitResult): number;

    /**
     * Evaluates the best allowed {@link HitResult} whose timing window contains `Math.abs(timeOffset)`,
     * checking from {@link HitResult.Perfect} down to {@link HitResult.Miss}.
     *
     * @param timeOffset - Signed offset from the object's target time, in milliseconds.
     * @returns Matching judgement, or {@link HitResult.None} if the offset falls outside the miss window.
     */
    public resultFor(timeOffset: number): HitResult {
        timeOffset = Math.abs(timeOffset);

        for (let result = HitResult.Perfect; result >= HitResult.Miss; --result) {
            if (this.isHitResultAllowed(result) && timeOffset <= this.windowFor(result))
                return result;
        }

        return HitResult.None;
    }
}

/** Default {@link HitWindows} implementation linearly interpolated across OD `0`, `5`, and `10` for {@link HitResult.Perfect} through {@link HitResult.Miss}. */
export class DefaultHitWindows extends HitWindows {
    private readonly perfect_window_range = new DifficultyRange(22.4, 19.4, 13.9);
    private readonly great_window_range = new DifficultyRange(64, 49, 34);
    private readonly good_window_range = new DifficultyRange(97, 82, 67);
    private readonly ok_window_range = new DifficultyRange(127, 112, 97);
    private readonly meh_window_range = new DifficultyRange(151, 136, 121);
    private readonly miss_window_range = new DifficultyRange(188, 173, 158);

    private perfect: number = 0;
    private great: number = 0;
    private good: number = 0;
    private ok: number = 0;
    private meh: number = 0;
    private miss: number = 0;

    public override setDifficulty(difficulty: number) {
        this.perfect = BeatmapDifficulty.difficultyRange(difficulty, this.perfect_window_range);
        this.great = BeatmapDifficulty.difficultyRange(difficulty, this.great_window_range);
        this.good = BeatmapDifficulty.difficultyRange(difficulty, this.good_window_range);
        this.ok = BeatmapDifficulty.difficultyRange(difficulty, this.ok_window_range);
        this.meh = BeatmapDifficulty.difficultyRange(difficulty, this.meh_window_range);
        this.miss = BeatmapDifficulty.difficultyRange(difficulty, this.miss_window_range);
    }

    /** Returns the interpolated half-window in milliseconds for {@link HitResult.Perfect} through {@link HitResult.Miss}, or `0` for other results. */
    public override windowFor(result: HitResult): number {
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
}

class EmptyHitWindows extends HitWindows {
    public override isHitResultAllowed(_result: HitResult): boolean {
        return true;
    }

    public override setDifficulty(_difficulty: number) {
    }

    public override windowFor(_result: HitResult): number {
        return 0;
    }
}