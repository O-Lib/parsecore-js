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
import type {HitObject} from "../Objects/HitObject";
import {HitResult} from "../Score/HitResult";
import {HitWindows} from "../Score/HitWindows";

/** Clock-rate-adjusted wrapper around a {@link HitObject} exposing timing deltas and sequence neighbors for difficulty skills. */
export class DifficultyHitObject {
    /** Time elapsed since {@link lastObject}'s start time divided by {@link clockRate}, in milliseconds. */
    public readonly deltaTime: number;
    /** Object start time divided by {@link clockRate}, in milliseconds. */
    public readonly startTime: number;
    /** Object end time divided by {@link clockRate}, in milliseconds. */
    public readonly endTime: number;
    /** Full (early + late) {@link HitResult.Great} hit window scaled by {@link clockRate}, in milliseconds. */
    public readonly hitWindowGreat: number;

    /**
     * Wraps a hit object for difficulty evaluation.
     *
     * @param baseObject - Underlying hit object represented by this wrapper.
     * @param lastObject - Preceding hit object used to compute {@link deltaTime}.
     * @param clockRate - Playback speed multiplier (for example, `1.5` for Double Time).
     * @param _difficultyHitObjects - Full ordered difficulty hit object list used by {@link previous} and {@link next}.
     * @param index - Zero-based position of this wrapper within the difficulty hit object list.
     */
    constructor(
        public baseObject: HitObject,
        public lastObject: HitObject,
        public clockRate: number,
        private readonly _difficultyHitObjects: DifficultyHitObject[],
        public index: number
    ) {
        this.deltaTime = (baseObject.startTime - lastObject.startTime) / clockRate;
        this.startTime = baseObject.startTime / clockRate;
        this.endTime = baseObject.getEndTime() / clockRate;
        this.hitWindowGreat = this.hitWindow(HitResult.Great);
    }

    /**
     * Returns an earlier difficulty hit object in the sequence, or `undefined` if out of bounds.
     *
     * @param skipCount - Number of intervening objects to skip (`0` returns the immediate predecessor).
     */
    public previous(skipCount = 0): DifficultyHitObject | undefined {
        const index = this.index - (skipCount + 1);
        return index >= 0 && index < this._difficultyHitObjects.length ? this._difficultyHitObjects[index] : undefined;
    }

    /**
     * Returns a later difficulty hit object in the sequence, or `undefined` if out of bounds.
     *
     * @param skipCount - Number of intervening objects to skip (`0` returns the immediate successor).
     */
    public next(skipCount = 0): DifficultyHitObject | undefined {
        const index = this.index + (skipCount + 1);
        return index >= 0 && index < this._difficultyHitObjects.length ? this._difficultyHitObjects[index] : undefined;
    }

    /**
     * Returns the full (`2x` half-window) timing window for `hitResult` adjusted by {@link clockRate}, in milliseconds.
     *
     * @param hitResult - Judgement tier to query.
     */
    protected hitWindow(hitResult: HitResult): number {
        return 2 * this.getRawHitWindow(hitResult) / this.clockRate;
    }

    /** Reads the unscaled half-window for `hitResult` from {@link baseObject} or its first nested object with non-empty hit windows. */
    private getRawHitWindow(hitResult: HitResult): number {
        if (this.baseObject.hitWindows && this.baseObject.hitWindows !== HitWindows.empty())
            return this.baseObject.hitWindows.windowFor(hitResult);

        for (const nested of this.baseObject.nestedHitObjects) {
            if (nested.hitWindows !== undefined && nested.hitWindows !== HitWindows.empty())
                return nested.hitWindows.windowFor(hitResult);
        }

        return 0;
    }

    [inspect.custom](): string {
        return `${this.constructor.name}{ Index: ${this.index}, StartTime: ${this.startTime}, DeltaTime: ${this.deltaTime} }`;
    }
}