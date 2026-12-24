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
import {Hit} from "../../Objects/Hit";
import type {TaikoDifficultyHitObject} from "../Preprocessing/TaikoDifficultyHitObject";

/** Static evaluator scoring per-note osu!taiko tapping stamina from same-color and overall note intervals. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class StaminaEvaluator {
    /**
     * Evaluates the raw stamina strain of `current`.
     * Returns `0` for non-{@link Hit} objects, or a base strain of `0.5` plus speed bonuses computed from the
     * same-color interval (spaced by `availableFingersFor`) and half of the two-note interval to `previous(1)`.
     *
     * @param current - Taiko difficulty hit object to evaluate.
     */
    public static evaluateDifficultyOf(current: DifficultyHitObject): number {
        if (!(current.baseObject instanceof Hit))
            return 0;

        const taikoObject = current as TaikoDifficultyHitObject;
        const taikoPreviousObject = current.previous(1) as TaikoDifficultyHitObject;
        const previousMono = taikoObject.previousMono(
            StaminaEvaluator.availableFingersFor(taikoObject) - 1
        );

        let objectStrain = 0.5;

        if (taikoPreviousObject === undefined)
            return objectStrain;

        if (previousMono !== undefined)
            objectStrain += StaminaEvaluator.speedBonus(
                    taikoObject.startTime - previousMono.startTime
                ) + 0.5 *
                StaminaEvaluator.speedBonus(
                    taikoObject.startTime - taikoPreviousObject.startTime
                );

        return objectStrain;
    }

    /**
     * Estimates how many fingers can alternate on `hitObject`: returns `2` when a color change lies within `300` ms
     * before or after the note, or `8` during sustained single-color sections.
     */
    private static availableFingersFor(hitObject: TaikoDifficultyHitObject): number {
        const previousColourChange = hitObject.colourData.previousColourChange;
        const nextColourChange = hitObject.colourData.nextColourChange;

        if (
            (previousColourChange !== undefined && hitObject.startTime - previousColourChange.startTime < 300)
            || (nextColourChange !== undefined && nextColourChange.startTime - hitObject.startTime < 300)
        )
            return 2;

        return 8;
    }

    /** Returns the speed bonus `20 / max(interval, 1)` for a tapping `interval` in milliseconds. */
    private static speedBonus(interval: number): number {
        interval = Math.max(interval, 1);
        return 20 / interval;
    }
}