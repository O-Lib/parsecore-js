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

import {sum} from "../../../Utils/Array";
import {logistic, pow} from "../../../Utils/DiffUtils";
import type {Mod} from "../../Mods/Mod";
import type {DifficultyHitObject} from "../DifficultyHitObject";
import {Skill} from "./Skill";

/** Skill that aggregates positive per-object difficulties in descending order using a harmonic-boosted power-law weight curve. */
export abstract class HarmonicSkill extends Skill {
    /** Sum of harmonic weights applied during the most recent {@link difficultyValue} evaluation. */
    protected objectWeightSum: number = 0;

    /**
     * Initializes a harmonic skill with the active mods.
     *
     * @param mods - Mods active during difficulty calculation.
     */
    protected constructor(mods: Mod[]) {
        super(mods);
    }

    /**
     * Numerator controlling how much extra weight the highest-ranked objects receive.
     * Defaults to `1`.
     */
    protected get harmonicScale(): number {
        return 1;
    }

    /**
     * Power-law exponent controlling how quickly object weights decay with rank index.
     * Defaults to `0.9`.
     */
    protected get decayExponent(): number {
        return 0.9;
    }

    /**
     * Transforms and sorts positive per-object difficulties in descending order, then sums them
     * using harmonic-decay weights. Updates {@link objectWeightSum} as a side effect.
     */
    public override get difficultyValue(): number {
        this.objectWeightSum = 0;

        if (this.objectDifficulties.length === 0)
            return 0;

        const difficulties = this.getTransformedDifficulties(this.objectDifficulties);
        let difficulty = 0;
        let index = 0;

        for (const obj of difficulties.filter(v => v > 0).sort((a, b) => b - a)) {
            const weight = (1 + (this.harmonicScale / (1 + index)))
                / (pow(index, this.decayExponent) + 1 + (this.harmonicScale / (1 + index)));

            this.objectWeightSum += weight;
            difficulty += obj * weight;
            index++;
        }

        return difficulty;
    }

    /**
     * Estimates the effective number of difficult objects by scoring each recorded object difficulty
     * through a logistic curve relative to the mean top-weighted difficulty (`difficultyValue / objectWeightSum`).
     * Requires {@link difficultyValue} to have been evaluated first so {@link objectWeightSum} is populated.
     *
     * @param difficultyValue - Aggregate difficulty value returned by {@link difficultyValue}.
     */
    public countTopWeightedObjectDifficulties(difficultyValue: number): number {
        if (this.objectDifficulties.length === 0)
            return 0;

        if (this.objectWeightSum === 0)
            return 0;

        const consistentTopObject = difficultyValue / this.objectWeightSum;

        if (consistentTopObject === 0)
            return 0;

        return sum(
            this.objectDifficulties, d => logistic(
                d / consistentTopObject, 0.88, 10, 1.1
            )
        );
    }

    /**
     * Converts a raw harmonic skill difficulty rating into base performance points (`4 * difficulty^3`).
     *
     * @param difficulty - Aggregate skill difficulty value.
     */
    public static difficultyToPerformance(difficulty: number): number {
        return 4 * pow(difficulty, 3);
    }

    /**
     * Computes the raw difficulty value for a single hit object.
     *
     * @param current - Difficulty hit object to evaluate.
     */
    protected abstract objectDifficultyOf(current: DifficultyHitObject): number

    protected override processInternal(current: DifficultyHitObject): number {
        return this.objectDifficultyOf(current);
    }

    /**
     * Transforms or scales per-object difficulties before sorting and harmonic weighting in {@link difficultyValue}.
     * Returns `difficulties` unchanged by default.
     *
     * @param difficulties - Raw per-object difficulty values recorded during processing.
     */
    protected getTransformedDifficulties(difficulties: number[]): number[] {
        return difficulties;
    }
}