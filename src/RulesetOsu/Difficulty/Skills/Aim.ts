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
import {StrainPeak, VariableLengthStrainSkill} from "../../../Ruleset/Difficulty/Skills/VariableLengthStrainSkill";
import type {Mod} from "../../../Ruleset/Mods/Mod";
import {maxOf, sum} from "../../../Utils/Array";
import {logistic, norm, pow} from "../../../Utils/DiffUtils";
import {Interpolation} from "../../../Utils/Interpolation";
import {clamp} from "../../../Utils/MathUtils";
import {OsuModAutopilot} from "../../Mods/OsuModAutopilot";
import {OsuModMagnetised} from "../../Mods/OsuModMagnetised";
import {OsuModRelax} from "../../Mods/OsuModRelax";
import {OsuModTouchDevice} from "../../Mods/OsuModTouchDevice";
import {Slider} from "../../Objects/Slider";
import {AgilityEvaluator, FlowAimEvaluator, SnapAimEvaluator} from "../Evaluators/Aim";
import type {OsuDifficultyHitObject} from "../OsuDifficultyHitObject";

/** Variable-length strain skill evaluating osu!standard cursor aim difficulty across snap, agility, and flow components. */
export class Aim extends VariableLengthStrainSkill {
    private currentStrain: number = 0;
    private readonly sliderStrains: number[] = [];

    /**
     * Initializes an osu!standard aim skill.
     *
     * @param mods - Mods active during difficulty calculation.
     * @param includeSliders - Whether slider travel distance and lazy slider positions are factored into aim strain.
     */
    constructor(
        mods: Mod[],
        public readonly includeSliders: boolean
    ) {
        super(mods);
    }

    /** Weighted count of difficult sliders, computed via a logistic curve over slider strains relative to the highest slider strain. */
    public get difficultySliders(): number {
        if (this.sliderStrains.length === 0)
            return 0;

        const maxSliderStrain = maxOf(this.sliderStrains);

        if (maxSliderStrain === 0)
            return 0;

        return sum(this.sliderStrains, strain => logistic(
            strain / maxSliderStrain, 0.5, 12
        ));
    }

    /**
     * Estimates the number of sliders contributing significantly to top aim strains,
     * scored through a logistic curve against `difficultyValue * (1 - decayWeight)`.
     *
     * @param difficultyValue - Aggregate aim difficulty value returned by {@link difficultyValue}.
     */
    public countTopWeightedSliders(difficultyValue: number): number {
        if (this.sliderStrains.length === 0)
            return 0;

        const consistentTopStrain = difficultyValue * (1 - this.decayWeight);

        if (consistentTopStrain === 0)
            return 0;

        return sum(this.sliderStrains, strain => logistic(
            strain / consistentTopStrain, 0.88, 10, 1.1
        ));
    }

    /** Computes total aim difficulty by integrating exponentially decaying weights over the reduced, descending strain peaks. */
    public override get difficultyValue(): number {
        let difficulty = 0;
        let time = 0;

        const strains = this.getReducedStrainPeaks();

        for (const strain of strains) {
            const startTime = time;
            const endTime = time + strain.sectionLength / this.maxSectionLength;
            const weight = pow(this.decayWeight, startTime) - pow(this.decayWeight, endTime);

            difficulty += strain.value * weight;
            time = endTime;
        }

        return difficulty / (1 - this.decayWeight);
    }

    /** Decays current aim strain from the previous object's start time to the new section boundary `time`. */
    protected override calculateInitialStrain(time: number, current: DifficultyHitObject): number {
        return this.currentStrain * this.strainDecay(time - (current.previous()?.startTime ?? 0));
    }

    /** Updates and returns aim strain for `current` (recording slider strains separately), or `0` when {@link OsuModAutopilot} is active. */
    protected override strainValueAt(current: DifficultyHitObject): number {
        if (this.mods.some(m => m instanceof OsuModAutopilot))
            return 0;

        const decay = this.strainDecay((current as OsuDifficultyHitObject).adjustedDeltaTime);

        this.currentStrain *= decay;
        this.currentStrain += this.calculateAdjustedDifficulty(current) * (1 - decay);

        if (current.baseObject instanceof Slider)
            this.sliderStrains.push(this.currentStrain);

        return this.currentStrain;
    }

    /** Computes the exponential aim strain decay factor (`0.2^(ms / 1000)`) over `ms` milliseconds. */
    private strainDecay(ms: number): number {
        return pow(0.2, ms / 1000);
    }

    /** Evaluates snap, agility, and flow aim components for `current`, combines them, and applies Magnetised and overall-difficulty adjustments. */
    private calculateAdjustedDifficulty(current: DifficultyHitObject): number {
        const skill_multiplier_snap = 70.9;
        const skill_multiplier_agility = 2.35;
        const skill_multiplier_flow = 242;

        const snapDifficulty = SnapAimEvaluator.evaluateDifficultyOf(current, this.includeSliders) * skill_multiplier_snap;
        const agilityDifficulty = AgilityEvaluator.evaluateDifficultyOf(current) * skill_multiplier_agility;
        const flowDifficulty = FlowAimEvaluator.evaluateDifficultyOf(current, this.includeSliders) * skill_multiplier_flow;

        let totalDifficulty = this.calculateTotalValue(snapDifficulty, agilityDifficulty, flowDifficulty);

        if (this.mods.some(m => m instanceof OsuModMagnetised)) {
            const magnetisedStrength = this.mods.find(m => m instanceof OsuModMagnetised)!.attractionStrength;
            totalDifficulty *= 1 - magnetisedStrength;
        }

        totalDifficulty *= 0.985 + pow(
            Math.max(0, (current as OsuDifficultyHitObject).overallDifficulty), 2
        ) / 4000;

        return totalDifficulty;
    }

    /** Blends combined snap/agility difficulty with flow difficulty using {@link calculateSnapFlowProbability}, applying TouchDevice and Relax adjustments. */
    private calculateTotalValue(snapDifficulty: number, agilityDifficulty: number, flowDifficulty: number): number {
        const skill_multiplier_total = 1.12;
        const combined_snap_norm_exponent = 1.2;

        let combinedSnapDifficulty = norm(combined_snap_norm_exponent, snapDifficulty, agilityDifficulty);
        const pSnap = this.calculateSnapFlowProbability(flowDifficulty / combinedSnapDifficulty);
        const pFlow = 1 - pSnap;

        if (this.mods.some(m => m instanceof OsuModTouchDevice)) {
            snapDifficulty = pow(snapDifficulty, 0.89);
            combinedSnapDifficulty = norm(combined_snap_norm_exponent, snapDifficulty, agilityDifficulty);
        }

        if (this.mods.some(m => m instanceof OsuModRelax)) {
            combinedSnapDifficulty *= 0.75;
            flowDifficulty *= 0.6;
        }

        const totalDifficulty = combinedSnapDifficulty * pSnap + flowDifficulty * pFlow;
        return totalDifficulty * skill_multiplier_total;
    }

    /** Computes the logistic probability weight favoring snap aim over flow aim given the ratio of flow to combined snap difficulty. */
    private calculateSnapFlowProbability(ratio: number): number {
        const k = 7.27;

        if (ratio === 0)
            return 0;

        if (Number.isNaN(ratio))
            return 1;

        return logistic(-k * Math.log(ratio));
    }

    /** Attenuates the highest strain peaks covering the first four seconds of peak duration in 20 ms chunks and returns all positive peaks sorted descending. */
    private getReducedStrainPeaks(): StrainPeak[] {
        const reduced_section_time = 4000;
        const reduced_strain_baseline = 0.727;
        const chunk_size = 20;

        let time = 0;
        let skipCount = 0;
        const strains = this.CurrentStrainPeaks.filter(p => p.value > 0);

        while (strains.length > skipCount && time < reduced_section_time) {
            const strain = strains[skipCount];

            for (let addedTime = 0; addedTime < strain.sectionLength; addedTime += chunk_size) {
                const scale = Math.log10(
                    Interpolation.lerp(
                        1, 10, clamp((time + addedTime) / reduced_section_time, 0, 1)
                    )
                );

                strains.push(new StrainPeak(
                    strain.value * Interpolation.lerp(reduced_strain_baseline, 1, scale),
                    Math.min(chunk_size, strain.sectionLength - addedTime)
                ));
            }

            time += strain.sectionLength;
            skipCount++;
        }

        return strains.slice(skipCount).sort((a, b) => b.value - a.value);
    }
}