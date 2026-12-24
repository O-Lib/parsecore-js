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
import {toF32, toInt} from "../../Utils/ConvertNumber";

/**
 * Base difficulty parameters for a beatmap, along with static helpers
 * for mapping 0–10 difficulty values onto gameplay ranges.
 */
export class BeatmapDifficulty {
    private _drainRate = 5;
    private _circleSize = 5;
    private _overallDifficulty = 5;
    private _approachRate = 5;

    /** Base slider velocity in hundreds of osu!pixels per beat. */
    public sliderMultiplier = 1.4;
    /** Number of slider ticks generated per beat. */
    public sliderTickRate = 1;

    /**
     * Health drain rate (HP, nominally 0–10).
     * Assigning a new value narrows it to a 32-bit float via `toF32`.
     */
    public get drainRate(): number {
        return this._drainRate;
    }

    public set drainRate(value: number) {
        this._drainRate = toF32(value);
    }

    /**
     * Circle size (CS, nominally 0–10; column/key count in osu!mania).
     * Assigning a new value narrows it to a 32-bit float via `toF32`.
     */
    public get circleSize(): number {
        return this._circleSize;
    }

    public set circleSize(value: number) {
        this._circleSize = toF32(value);
    }

    /**
     * Overall difficulty (OD, nominally 0–10), controlling hit windows and spinner requirements.
     * Assigning a new value narrows it to a 32-bit float via `toF32`.
     */
    public get overallDifficulty(): number {
        return this._overallDifficulty;
    }

    public set overallDifficulty(value: number) {
        this._overallDifficulty = toF32(value);
    }

    /**
     * Approach rate (AR, nominally 0–10), controlling preempt and fade-in durations.
     * Assigning a new value narrows it to a 32-bit float via `toF32`.
     */
    public get approachRate(): number {
        return this._approachRate;
    }

    public set approachRate(value: number) {
        this._approachRate = toF32(value);
    }

    /** Creates a copy of this {@link BeatmapDifficulty} with identical settings. */
    public clone(): BeatmapDifficulty {
        const difficulty = new BeatmapDifficulty();
        difficulty.drainRate = this.drainRate;
        difficulty.circleSize = this.circleSize;
        difficulty.overallDifficulty = this.overallDifficulty;
        difficulty.approachRate = this.approachRate;
        difficulty.sliderMultiplier = this.sliderMultiplier;
        difficulty.sliderTickRate = this.sliderTickRate;

        return difficulty;
    }

    /**
     * Overwrites this instance's settings with values from another {@link BeatmapDifficulty}.
     *
     * @param other - Source difficulty settings to copy from.
     * @returns This instance for chaining.
     */
    public copyFrom(other: BeatmapDifficulty): this {
        this.drainRate = other.drainRate
        this.circleSize = other.circleSize
        this.overallDifficulty = other.overallDifficulty
        this.approachRate = other.approachRate
        this.sliderMultiplier = other.sliderMultiplier
        this.sliderTickRate = other.sliderTickRate

        return this
    }

    /**
     * Normalizes a 0–10 difficulty value to a signed offset centered at 5 (`(difficulty - 5) / 5`, mapping `0` to `-1`, `5` to `0`, and `10` to `1`).
     *
     * @param difficulty - Difficulty value on the 0–10 scale.
     */
    public static difficultyRange(difficulty: number): number;
    /**
     * Piecewise-linearly maps a 0–10 difficulty value onto the breakpoints of a {@link DifficultyRange}.
     *
     * @param difficulty - Difficulty value on the 0–10 scale.
     * @param range - Target breakpoints corresponding to difficulty 0, 5, and 10.
     */
    public static difficultyRange(
        difficulty: number,
        range: DifficultyRange,
    ): number;
    /**
     * Piecewise-linearly maps a 0–10 difficulty value onto custom breakpoints for difficulty 0, 5, and 10.
     * Values below 5 interpolate between `min` and `mid`; values above 5 interpolate between `mid` and `max`.
     *
     * @param difficulty - Difficulty value on the 0–10 scale.
     * @param min - Value at difficulty 0.
     * @param mid - Value at difficulty 5.
     * @param max - Value at difficulty 10.
     */
    public static difficultyRange(
        difficulty: number,
        min: number,
        mid: number,
        max: number,
    ): number;
    public static difficultyRange(
        difficulty: number,
        x?: number | DifficultyRange,
        mid?: number,
        max?: number,
    ): number {
        const difficultyRange = (difficulty - 5) / 5;

        if (x === undefined)
            return difficultyRange;

        if (x instanceof DifficultyRange)
            return BeatmapDifficulty.difficultyRange(difficulty, x.min, x.mid, x.max);

        const min = x as number;
        mid = mid as number;
        max = max as number;

        if (difficulty > 5)
            return mid + (max - mid) * difficultyRange;

        if (difficulty < 5)
            return mid + (mid - min) * difficultyRange;

        return mid;
    }

    /**
     * Maps a 0–10 difficulty value onto a {@link DifficultyRange} and truncates the result to a 32-bit integer via `toInt`.
     *
     * @param difficulty - Difficulty value on the 0–10 scale.
     * @param range - Target breakpoints corresponding to difficulty 0, 5, and 10.
     */
    public static difficultyRangeInt(
        difficulty: number,
        range: DifficultyRange,
    ): number {
        return toInt(
            BeatmapDifficulty.difficultyRange(
                difficulty,
                range.min,
                range.mid,
                range.max,
            ),
        );
    }

    /**
     * Inverts {@link difficultyRange}, recovering the 0–10 difficulty value that maps to a given output value.
     *
     * @param difficulty - Mapped output value to invert back to the 0–10 scale.
     * @param diff0 - Output value corresponding to difficulty 0.
     * @param diff5 - Output value corresponding to difficulty 5.
     * @param diff10 - Output value corresponding to difficulty 10.
     */
    public static inverseDifficultyRange(
        difficulty: number,
        diff0: number,
        diff5: number,
        diff10: number,
    ): number {
        return Math.sign(difficulty - diff5) === Math.sign(diff10 - diff5)
            ? ((difficulty - diff5) / (diff10 - diff5)) * 5 + 5
            : ((difficulty - diff5) / (diff5 - diff0)) * 5 + 5;
    }

    [inspect.custom](): string {
        return `BeatmapDifficulty(
            DrainRate: ${this.drainRate},
            CircleSize: ${this.circleSize},
            OverallDifficulty: ${this.overallDifficulty},
            ApproachRate: ${this.approachRate},
            SliderMultiplier: ${this.sliderMultiplier},
            SliderTickRate: ${this.sliderTickRate}
        )`;
    }
}

/** Three-point piecewise-linear range defining mapped values at difficulty 0, 5, and 10. */
export class DifficultyRange {
    /**
     * Creates a difficulty range from its 0, 5, and 10 breakpoints.
     *
     * @param min - Value corresponding to difficulty 0.
     * @param mid - Value corresponding to difficulty 5.
     * @param max - Value corresponding to difficulty 10.
     */
    constructor(
        public min: number,
        public mid: number,
        public max: number,
    ) {
    }
}
