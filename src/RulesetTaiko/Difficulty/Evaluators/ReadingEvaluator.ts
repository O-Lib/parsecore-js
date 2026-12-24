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

import type {DifficultyHitObject} from "../../../Ruleset/Difficulty/DifficultyHitObject";
import {logistic} from "../../../Utils/DiffUtils";
import type {TaikoDifficultyHitObject} from "../Preprocessing/TaikoDifficultyHitObject";

/** Static evaluator scoring osu!taiko reading difficulty from effective scroll speed and note density. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class ReadingEvaluator {
    /**
     * Evaluates the reading difficulty of `current` from its `effectiveBPM` and `deltaTime`.
     * Combines a mid-velocity logistic curve (`360–480` BPM, weighted `0.5`) with a high-velocity curve
     * (`480–640` BPM) whose weight, center, and slope are damped when notes are densely packed relative to scroll speed.
     *
     * @param current - Taiko difficulty hit object to evaluate.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        const taikoObject = current as TaikoDifficultyHitObject

        const highVelocity = new VelocityRange(480, 640)
        const midVelocity = new VelocityRange(360, 480)
        const effectiveBPM = Math.max(1, taikoObject.effectiveBPM)
        const midVelocityDifficulty = 0.5 *
            logistic(effectiveBPM, midVelocity.center, 1 / (midVelocity.range / 10))

        const expectedDeltaTime = 21000 / effectiveBPM
        const objectDensity = expectedDeltaTime / Math.max(1, taikoObject.deltaTime)
        const densityPenalty = logistic(objectDensity, 0.925, 15)
        const highVelocityDifficulty = (1 - 0.33 * densityPenalty) *
            logistic(
                effectiveBPM,
                highVelocity.center + 8 * densityPenalty,
                (1 + 0.5 * densityPenalty) / (highVelocity.range / 10)
            )

        return midVelocityDifficulty + highVelocityDifficulty
    }
}

/** Immutable BPM interval used by {@link ReadingEvaluator} to parameterize velocity difficulty curves. */
class VelocityRange {
    /**
     * Creates a frozen velocity range.
     *
     * @param min - Lower bound of the effective BPM range.
     * @param max - Upper bound of the effective BPM range.
     */
    constructor(
        public readonly min: number,
        public readonly max: number
    ) {
        Object.freeze(this)
    }

    /** Midpoint `(min + max) / 2` of the BPM range. */
    public get center(): number {
        return (this.max + this.min) / 2
    }

    /** Width `max - min` of the BPM range. */
    public get range(): number {
        return this.max - this.min
    }
}