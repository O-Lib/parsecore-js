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
import {logistic} from "../../../Utils/DiffUtils";
import type {Mod} from "../../Mods/Mod";
import type {DifficultyHitObject} from "../DifficultyHitObject";
import {Skill} from "./Skill";

/** Skill that partitions a beatmap into fixed-length time sections, tracks peak strain per section, and sums peaks with geometric decay weights. */
export abstract class StrainSkill extends Skill {
    private currentSectionPeak: number = 0;
    private currentSectionEnd: number = 0;
    private readonly strainPeaks: number[] = [];

    /**
     * Initializes a fixed-section strain skill with the active mods.
     *
     * @param mods - Mods active during difficulty calculation.
     */
    protected constructor(mods: Mod[]) {
        super(mods);
    }

    /**
     * Multiplicative decay factor applied to each successively lower section peak.
     * Defaults to `0.9`.
     */
    protected get decayWeight(): number {
        return 0.9;
    }

    /**
     * Duration of each strain sampling section, in milliseconds.
     * Defaults to `400`.
     */
    protected get sectionLength(): number {
        return 400;
    }

    /**
     * Estimates the effective count of difficult objects by scoring each object's strain through a logistic curve
     * relative to the consistent top strain (`difficultyValue * (1 - decayWeight)`).
     *
     * @param difficultyValue - Aggregate difficulty value returned by {@link difficultyValue}.
     */
    public countTopWeightedStrains(difficultyValue: number): number {
        if (this.objectDifficulties.length === 0)
            return 0;

        const consistentTopStrain = difficultyValue * (1 - this.decayWeight);

        if (consistentTopStrain === 0)
            return this.objectDifficulties.length;

        return sum(
            this.objectDifficulties, s => logistic(
                s / consistentTopStrain, 0.88, 10, 1.1
            )
        );
    }

    /** Returns a copy of all completed section peaks followed by the current open section's peak. */
    public getCurrentStrainPeaks(): number[] {
        return [...this.strainPeaks, this.currentSectionPeak];
    }

    /**
     * Sorts positive section strain peaks in descending order and sums them with geometrically
     * decaying weights starting at `1` and multiplying by {@link decayWeight} per rank.
     */
    public override get difficultyValue(): number {
        let difficulty = 0;
        let weight = 1;

        const peaks = this.getCurrentStrainPeaks().filter(p => p > 0);

        for (const strain of peaks.sort((a, b) => b - a)) {
            difficulty += strain * weight;
            weight *= this.decayWeight;
        }

        return difficulty;
    }

    /**
     * Computes the strain value at the given hit object.
     *
     * @param current - Difficulty hit object to evaluate.
     */
    protected abstract strainValueAt(current: DifficultyHitObject): number

    /**
     * Computes the starting strain carried into a newly opened section boundary.
     *
     * @param time - Section boundary timestamp, in milliseconds.
     * @param current - Next difficulty hit object occurring after the section boundary.
     */
    protected abstract calculateInitialStrain(time: number, current: DifficultyHitObject): number

    /**
     * Advances through any elapsed {@link sectionLength} boundaries, updates the current section peak
     * using {@link strainValueAt}, and returns the object's strain.
     *
     * @param current - Difficulty hit object to process.
     */
    protected override processInternal(current: DifficultyHitObject): number {
        if (current.index === 0)
            this.currentSectionEnd = Math.ceil(current.startTime / this.sectionLength) * this.sectionLength;

        while (current.startTime > this.currentSectionEnd) {
            this.strainPeaks.push(this.currentSectionPeak);
            this.currentSectionPeak = this.calculateInitialStrain(this.currentSectionEnd, current);
            this.currentSectionEnd += this.sectionLength;
        }

        const strain = this.strainValueAt(current);
        this.currentSectionPeak = Math.max(strain, this.currentSectionPeak);

        return strain;
    }
}