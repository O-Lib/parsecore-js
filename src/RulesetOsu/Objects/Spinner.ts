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

import type {HasDuration} from "../../Interfaces/HitObjects/HasDuration";
import {BeatmapDifficulty, DifficultyRange} from "../../Parse/Sections/BeatmapDifficulty";
import type {ControlPointInfo} from "../../Parse/Sections/ControlPointInfo";
import type {Judgement} from "../../Ruleset/Judgements";
import {HitWindows} from "../../Ruleset/Score/HitWindows";
import {toF32, toInt} from "../../Utils/ConvertNumber";
import {Vector2} from "../../Utils/Vector2";
import {OsuJudgement, SpinnerBonusTickJudgement, SpinnerTickJudgement} from "../Judgements";
import {OsuHitObject} from "./OsuHitObject";

/** osu!standard spinner object requiring cursor rotations over a fixed duration. */
export class Spinner extends OsuHitObject implements HasDuration {
    private readonly bonus_spins_gap = 2;

    /** Difficulty range mapping overall difficulty (OD 0 / 5 / 10) to the RPM required to clear a spinner (`90` / `150` / `225`). */
    public static readonly clear_rpm_range = new DifficultyRange(90, 150, 225);
    /** Difficulty range mapping overall difficulty (OD 0 / 5 / 10) to the RPM used to cap bonus spins (`250` / `380` / `430`). */
    public static readonly complete_rpm_range = new DifficultyRange(250, 380, 430);

    /** Active duration of the spinner, in milliseconds. */
    public duration: number = 0;
    /** Minimum number of full rotations needed to pass the spinner, computed in {@link applyDefaultsToSelf}. */
    public spinsRequired: number = 1;
    /** Maximum number of bonus rotations awardable beyond {@link spinsRequiredForBonus}. */
    public maximumBonusSpins: number = 1;

    /**
     * End timestamp of the spinner, in milliseconds.
     * Assigning a new value updates {@link duration}.
     */
    public get endTime(): number {
        return this.startTime + this.duration;
    }

    public set endTime(value: number) {
        this.duration = value - this.startTime;
    }

    /** Number of completed rotations required before bonus ticks begin (`spinsRequired + 2`). */
    public get spinsRequiredForBonus(): number {
        return this.spinsRequired + this.bonus_spins_gap;
    }

    /** Always returns {@link Vector2.zero} because spinners are never offset by stacking. */
    public override get stackOffset(): Vector2 {
        return Vector2.zero;
    }

    protected override get isSpinner(): boolean {
        return true;
    }

    /** Creates an {@link OsuJudgement} for spinner completion. */
    public override createJudgement(): Judgement {
        return new OsuJudgement();
    }

    /**
     * Calculates {@link spinsRequired} and {@link maximumBonusSpins} from {@link duration} and
     * overall difficulty using integer truncation with a small floating-point tolerance.
     *
     * @param controlPointInfo - Beatmap timing and effect control points.
     * @param difficulty - Beatmap difficulty settings.
     */
    protected override applyDefaultsToSelf(controlPointInfo: ControlPointInfo, difficulty: BeatmapDifficulty) {
        super.applyDefaultsToSelf(controlPointInfo, difficulty);
        const duration_error = 0.0001;

        const minRps = BeatmapDifficulty.difficultyRange(
            difficulty.overallDifficulty, Spinner.clear_rpm_range
        ) / 60;

        const maxRps = BeatmapDifficulty.difficultyRange(
            difficulty.overallDifficulty, Spinner.complete_rpm_range
        ) / 60;

        const secondsDuration = this.duration / 1000;

        this.spinsRequired = toInt(minRps * secondsDuration + duration_error);
        this.maximumBonusSpins = Math.max(
            0,
            toInt(maxRps * secondsDuration + duration_error) - this.spinsRequired - this.bonus_spins_gap
        );
    }

    /** Populates evenly spaced nested {@link SpinnerTick} and {@link SpinnerBonusTick} objects across {@link duration} using 32-bit float progress ratios. */
    protected override createNestedHitObjects() {
        super.createNestedHitObjects();

        const totalSpins = this.maximumBonusSpins + this.spinsRequired + this.bonus_spins_gap;

        for (let i = 0; i < totalSpins; i++) {
            const startTime = this.startTime + toF32((i + 1) / totalSpins) * this.duration;

            if (i < this.spinsRequiredForBonus) {
                const spinnerTick = new SpinnerTick();
                spinnerTick.startTime = startTime;
                spinnerTick.spinnerDuration = this.duration;

                this.addNested(spinnerTick)
            } else {
                const spinnerBonusTick = new SpinnerBonusTick();
                spinnerBonusTick.startTime = startTime;
                spinnerBonusTick.spinnerDuration = this.duration;
                spinnerBonusTick.samples = [this.createHitSampleInfo("spinnerbonus")];

                this.addNested(spinnerBonusTick)
            }
        }
    }

    /** Returns empty hit windows because spinners are judged by rotation count rather than tap timing. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }
}

/** Nested rotation tick representing a standard spin step inside a {@link Spinner}. */
export class SpinnerTick extends OsuHitObject {
    /** Total duration of the parent spinner, in milliseconds. */
    public spinnerDuration: number = 0;

    /** Creates a {@link SpinnerTickJudgement}. */
    public override createJudgement(): Judgement {
        return new SpinnerTickJudgement();
    }

    /** Returns empty hit windows. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }
}

/** Nested bonus rotation tick awarded once a {@link Spinner} exceeds {@link Spinner.spinsRequiredForBonus}. */
export class SpinnerBonusTick extends SpinnerTick {
    /** Creates a {@link SpinnerBonusTickJudgement}. */
    public override createJudgement(): Judgement {
        return new SpinnerBonusTickJudgement();
    }
}