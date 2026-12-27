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

import {GeometricSeries} from "../../../Ruleset/Difficulty/Aggregation.ts";
import type {DifficultyHitObject} from "../../../Ruleset/Difficulty/DifficultyHitObject";
import {StrainDecaySkill} from "../../../Ruleset/Difficulty/Skills/StrainDecaySkill";
import {VariableLengthStrainSkill} from "../../../Ruleset/Difficulty/Skills/VariableLengthStrainSkill.ts";
import type {Mod} from "../../../Ruleset/Mods/Mod";
import {pow} from "../../../Utils/DiffUtils";
import {IndividualStrainEvaluator} from "../Evaluators/IndividualStrainEvaluator";
import {OverallStrainEvaluator} from "../Evaluators/OverallStrainEvaluator";
import type {ManiaDifficultyHitObject} from "../ManiaDifficultyHitObject";

/** osu!mania strain skill combining decaying per-column peak strain with global cross-column strain. */
export class Strain extends VariableLengthStrainSkill {
    private readonly individual_decay_base = 0.125;
    private readonly overall_decay_base = 0.3;
    private readonly individualStrains: number[];
    private highestIndividualStrain: number = 0;
    private overallStrain: number;

    /**
     * Initializes the mania strain skill for the specified column count.
     *
     * @param mods - Mods active during difficulty calculation.
     * @param totalColumns - Total number of key columns tracked for individual strain decay.
     */
    constructor(mods: Mod[], totalColumns: number) {
        super(mods);
        this.individualStrains = new Array<number>(totalColumns).fill(0);
        this.overallStrain = 1;
    }

    public override get difficultyValue(): number {
        return GeometricSeries.reduceStrains(this.getCurrentStrainPeaks());
    }

    /**
     * Decays and updates the current column's individual strain (`0.125/s` base) and overall strain (`0.3/s` base),
     * keeping the peak individual strain across simultaneous chords (`deltaTime <= 1` ms),
     * and returns the delta needed to set {@link currentStrain} to `highestIndividualStrain + overallStrain`.
     *
     * @param current - {@link ManiaDifficultyHitObject} to evaluate.
     */
    protected override strainValueAt(current: DifficultyHitObject): number {
        const maniaCurrent = current as ManiaDifficultyHitObject;

        this.individualStrains[maniaCurrent.column] = this.applyDecay(
            this.individualStrains[maniaCurrent.column], maniaCurrent.columnStrainTime, this.individual_decay_base
        );
        this.individualStrains[maniaCurrent.column] += IndividualStrainEvaluator.evaluateDifficultyOf(current);

        this.highestIndividualStrain = maniaCurrent.deltaTime <= 1
            ? Math.max(this.highestIndividualStrain, this.individualStrains[maniaCurrent.column])
            : this.individualStrains[maniaCurrent.column];


        this.overallStrain = this.applyDecay(this.overallStrain, maniaCurrent.deltaTime, this.overall_decay_base);
        this.overallStrain += OverallStrainEvaluator.evaluateDifficultyOf(current);

        return this.highestIndividualStrain + this.overallStrain;
    }

    /**
     * Decays both individual peak strain and overall strain independently from the previous object's
     * start time to the new section boundary `time`.
     *
     * @param time - Section start timestamp, in milliseconds.
     * @param current - First difficulty hit object in the new section.
     */
    protected override calculateInitialStrain(time: number, current: DifficultyHitObject): number {
        return this.applyDecay(
            this.highestIndividualStrain, time - (current.previous()?.startTime ?? 0), this.individual_decay_base
        ) + this.applyDecay(
            this.overallStrain, time - (current.previous()?.startTime ?? 0), this.overall_decay_base
        );
    }

    private applyDecay(value: number, deltaTime: number, decayBase: number): number {
        return value * pow(decayBase, deltaTime / 1000);
    }
}