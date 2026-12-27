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
import {StrainDecaySkill} from "../../../Ruleset/Difficulty/Skills/StrainDecaySkill";
import type {Mod} from "../../../Ruleset/Mods/Mod";
import {logistic} from "../../../Utils/DiffUtils";
import {RhythmEvaluator} from "../Evaluators/RhythmEvaluator";
import {StaminaEvaluator} from "../Evaluators/StaminaEvaluator";
import {GeometricSeries} from "../../../Ruleset/Difficulty/Aggregation.ts";

/** Strain-decay skill measuring osu!taiko rhythm complexity weighted by tapping speed demand. */
export class Rhythm extends StrainDecaySkill {
    protected override skillMultiplier = 1;
    protected override strainDecayBase = 0.4;

    /**
     * Initializes the rhythm skill with the active mods.
     *
     * @param mods - Mods active during difficulty calculation.
     */
    constructor(mods: Mod[]) {
        super(mods);
    }

    public override get difficultyValue(): number {
        return GeometricSeries.reduce(this.getCurrentStrainPeaks())
    }

    /**
     * Evaluates rhythm complexity via {@link RhythmEvaluator.evaluateDifficultyOf} and gates it through
     * a logistic curve on excess tapping stamina (`StaminaEvaluator.evaluateDifficultyOf(current) - 0.5`),
     * damping rhythm strain on slow passages.
     *
     * @param current - Taiko difficulty hit object to evaluate.
     */
    protected override strainValueOf(current: DifficultyHitObject): number {
        let difficulty = RhythmEvaluator.evaluateDifficultyOf(current);

        const staminaDifficulty = StaminaEvaluator.evaluateDifficultyOf(current) - 0.5;

        difficulty *= logistic(staminaDifficulty, 1 / 15, 50);
        return difficulty;
    }
}