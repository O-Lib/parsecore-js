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
import {Skill} from "../../../Ruleset/Difficulty/Skills/Skill.ts";
import type {Mod} from "../../../Ruleset/Mods/Mod";
import {maxOf, sum} from "../../../Utils/Array";
import {logistic, pow} from "../../../Utils/DiffUtils";
import {OsuModAutopilot} from "../../Mods/OsuModAutopilot";
import {OsuModRelax} from "../../Mods/OsuModRelax";
import {Slider} from "../../Objects/Slider";
import {RhythmEvaluator, SpeedEvaluator, StaminaEvaluator} from "../Evaluators/Speed";
import type {OsuDifficultyHitObject} from "../OsuDifficultyHitObject";
import {HarmonicSeries} from "../../../Ruleset/Difficulty/Aggregation.ts";

/** Harmonic skill evaluating osu!standard tapping speed and rhythm complexity. */
export class Speed extends Skill {
    private readonly sliderStrains: number[] = [];
    private currentBurstStrain: number = 0;
    private currentStaminaStrain: number = 0;
    private currentRhythm: number = 0;
    private harmonicWeightSum: number = 0;

    /**
     * Initializes an osu!standard speed skill.
     *
     * @param mods - Mods active during difficulty calculation.
     */
    constructor(mods: Mod[]) {
        super(mods);
    }

    public override get difficultyValue(): number {
        if (this.objectDifficulties.length === 0)
            return 0

        const {difficulty, weightSum} = HarmonicSeries.reduce(this.objectDifficulties, 20)
        this.harmonicWeightSum = weightSum

        return difficulty
    }

    /** Effective number of speed-relevant notes, weighted via a logistic curve relative to the maximum recorded speed strain. */
    public get relevantObjectCount(): number {
        if (this.objectDifficulties.length === 0)
            return 0;

        const maxStrain = maxOf(this.objectDifficulties);
        if (maxStrain === 0)
            return 0;

        return sum(this.objectDifficulties, strain => logistic(
            strain / maxStrain, 0.5, 12
        ));
    }

    /**
     * Estimates how many sliders contribute significantly to top speed strains,
     * scored through a logistic curve against `difficultyValue / objectWeightSum`.
     *
     * @param difficultyValue - Aggregate speed difficulty value returned by {@link difficultyValue}.
     */
    public countTopWeightedSliders(difficultyValue: number): number {
        if (this.sliderStrains.length === 0)
            return 0;

        if (this.harmonicWeightSum === 0)
            return 0;

        const consistentTopObject = difficultyValue / this.harmonicWeightSum;
        if (consistentTopObject === 0)
            return 0;

        return sum(this.sliderStrains, s => logistic(
            s / consistentTopObject, 0.88, 10, 1.1
        ));
    }

    public countTopWeightedObjectDifficulties(difficultyValue: number): number {
        if (this.objectDifficulties.length === 0 || this.harmonicWeightSum === 0)
            return 0

        const consistentTopObject = difficultyValue / this.harmonicWeightSum

        if (consistentTopObject === 0)
            return 0

        return sum(this.objectDifficulties, d => logistic(
            d / consistentTopObject, 0.88, 10, 1.1
        ))
    }

    /** Computes speed strain for `current` multiplied by {@link RhythmEvaluator} complexity (recording slider strains separately), or `0` when {@link OsuModRelax} is active. */
    protected override processInternal(current: DifficultyHitObject): number {
        const total_multiplier = 1;
        const burst_multiplier = 0.985;
        const stamina_multiplier = 0.043;

        if (this.mods.some(m => m instanceof OsuModRelax))
            return 0;

        const burstDifficulty = this.adjustDifficulty(SpeedEvaluator.evaluateDifficultyOf(current));
        const staminaDifficulty = this.adjustDifficulty(StaminaEvaluator.evaluateDifficultyOf(current));

        this.currentRhythm = RhythmEvaluator.evaluateDifficultyOf(current);
        this.currentBurstStrain *= this.strainDecayBurst((current as OsuDifficultyHitObject).adjustedDeltaTime);
        this.currentBurstStrain += burstDifficulty * burst_multiplier;
        this.currentStaminaStrain *= this.strainDecayStamina((current as OsuDifficultyHitObject).adjustedDeltaTime);
        this.currentStaminaStrain += staminaDifficulty * stamina_multiplier;

        const totalValue = (
            this.currentBurstStrain * this.currentRhythm + this.currentStaminaStrain
        ) * total_multiplier;

        if (current.baseObject instanceof Slider)
            this.sliderStrains.push(totalValue);

        return totalValue;
    }

    /** Computes the exponential speed strain decay factor (`0.3^(ms / 1000)`) over `ms` milliseconds. */
    private strainDecayBurst(ms: number): number {
        return pow(0.3, ms / 1000);
    }

    private strainDecayStamina(ms: number): number {
        return pow(0.1, pow(ms / 1000, 2.5) * 2.75);
    }

    /** Evaluates {@link SpeedEvaluator} for `current` and halves the result when {@link OsuModAutopilot} is active. */
    private adjustDifficulty(difficulty: number): number {
        if (this.mods.some(m => m instanceof OsuModAutopilot))
            difficulty *= 0.5;

        return difficulty;
    }
}