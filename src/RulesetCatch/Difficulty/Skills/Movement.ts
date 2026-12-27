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

import {HarmonicSeries} from "../../../Ruleset/Difficulty/Aggregation.ts";
import type {DifficultyHitObject} from "../../../Ruleset/Difficulty/DifficultyHitObject";
import {StrainDecaySkill} from "../../../Ruleset/Difficulty/Skills/StrainDecaySkill";
import type {Mod} from "../../../Ruleset/Mods/Mod";
import {pow} from "../../../Utils/DiffUtils.ts";
import {lerp} from "../../../Utils/MathUtils.ts";
import {MovementEvaluator} from "../Evaluators/MovementEvaluator";

/** Strain skill measuring horizontal catcher movement difficulty across an osu!catch beatmap using `750` ms strain sections. */
export class Movement extends StrainDecaySkill {
    protected override skillMultiplier = 1;
    protected override strainDecayBase = 0.05;

    /**
     * Initializes the osu!catch movement skill with the active mods.
     *
     * @param mods - Mods active during difficulty calculation.
     */
    constructor(
        mods: Mod[],
        private readonly circleSize: number
    ) {
        super(mods);
    }

    protected override get decayWeight(): number {
        return 0.94;
    }

    protected override get sectionLength(): number {
        return 750;
    }

    public override get difficultyValue(): number {
        if (this.objectDifficulties.length === 0)
            return 0;

        const reduced_difficulty_sections = 40;
        const reduced_difficulty_base_line = 0.5;
        const reduced_difficulty_power = 0.5;

        const peaks = this.getCurrentStrainPeaks();

        for (
            let sectionLength = 0;
            sectionLength < Math.min(reduced_difficulty_sections, peaks.length);
            sectionLength++
        ) {
            const scale = pow(
                Math.min(1, sectionLength / reduced_difficulty_sections),
                reduced_difficulty_power
            );
            peaks[sectionLength] *= lerp(reduced_difficulty_base_line, 1, scale);
        }

        const {difficulty} = HarmonicSeries.reduce(peaks, 15, 0.7);
        return difficulty;
    }

    /** Evaluates per-object movement strain via {@link MovementEvaluator.evaluateDifficultyOf}. */
    protected override strainValueOf(current: DifficultyHitObject): number {
        return MovementEvaluator.evaluateDifficultyOf(current, this.circleSize);
    }
}