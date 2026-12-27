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
import {StrainSkill} from "../../../Ruleset/Difficulty/Skills/StrainSkill";
import type {Mod} from "../../../Ruleset/Mods/Mod";
import {logistic, pow, reverseLerp} from "../../../Utils/DiffUtils";
import {StaminaEvaluator} from "../Evaluators/StaminaEvaluator";
import type {TaikoDifficultyHitObject} from "../Preprocessing/TaikoDifficultyHitObject";
import {GeometricSeries} from "../../../Ruleset/Difficulty/Aggregation.ts";

/**
 * Strain skill measuring osu!taiko tapping stamina, supporting both full multi-color stamina
 * and sustained single-color stamina evaluation passes.
 */
export class Stamina extends StrainSkill {
    private readonly skill_multiplier = 1.1;
    private readonly strain_decay_base = 0.4;
    private currentStrain = 0;

    /**
     * Initializes the stamina skill for a standard or single-color stamina pass.
     *
     * @param mods - Mods active during difficulty calculation.
     * @param singleColourStamina - When `true`, isolates sustained single-color stamina by omitting the mono-length bonus, applying a logistic mono-streak weighting to returned strain, and zeroing initial section strain.
     * @param isConvert - Whether the beatmap is converted from osu!standard, disabling the mono-streak length bonus.
     */
    constructor(
        mods: Mod[],
        public readonly singleColourStamina: boolean,
        private readonly isConvert: boolean
    ) {
        super(mods);
    }

    public override get difficultyValue(): number {
        return GeometricSeries.reduce(this.getCurrentStrainPeaks())
    }

    /**
     * Decays running strain over `current.deltaTime`, adds {@link StaminaEvaluator.evaluateDifficultyOf} scaled by `1.1`
     * (plus up to a `1.5x` mono-streak length bonus on non-convert multi-color passes), and returns either the updated
     * strain or—when {@link singleColourStamina} is `true`—a logistic-weighted value ramping up over long mono streaks.
     *
     * @param current - Taiko difficulty hit object to evaluate.
     */
    protected override strainValueAt(current: DifficultyHitObject): number {
        this.currentStrain *= this.strainDecay(current.deltaTime);
        let staminaDifficulty = StaminaEvaluator.evaluateDifficultyOf(current) * this.skill_multiplier;

        const taikoObject = current as TaikoDifficultyHitObject;
        const index = taikoObject?.colourData.getMonoStreakIndex(taikoObject);
        const monoLengthBonus = this.isConvert ? 1 : 1 + 0.5 * reverseLerp(index, 5, 20);

        if (!this.singleColourStamina)
            staminaDifficulty *= monoLengthBonus;

        this.currentStrain += staminaDifficulty;

        return this.singleColourStamina ? logistic(-(index - 10) / 2, this.currentStrain) : this.currentStrain;
    }

    /**
     * Returns `0` during single-color stamina passes; otherwise decays running strain from the previous object's
     * start time to the section boundary `time`.
     *
     * @param time - Section boundary timestamp, in milliseconds.
     * @param current - Next difficulty hit object occurring after the section boundary.
     */
    protected override calculateInitialStrain(time: number, current: DifficultyHitObject): number {
        return this.singleColourStamina
            ? 0
            : this.currentStrain * this.strainDecay(time - current.previous()!.startTime);
    }

    private strainDecay(ms: number): number {
        return pow(this.strain_decay_base, ms / 1000);
    }
}