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
import {HarmonicSkill} from "../../../Ruleset/Difficulty/Skills/HarmonicSkill";
import type {Mod} from "../../../Ruleset/Mods/Mod";
import {sum} from "../../../Utils/Array";
import {logistic, pow} from "../../../Utils/DiffUtils";
import {Interpolation} from "../../../Utils/Interpolation";
import {clamp} from "../../../Utils/MathUtils";
import {OsuModAutopilot} from "../../Mods/OsuModAutopilot";
import {OsuModHidden} from "../../Mods/OsuModHidden";
import {OsuModMagnetised} from "../../Mods/OsuModMagnetised";
import {OsuModRelax} from "../../Mods/OsuModRelax";
import {OsuModTouchDevice} from "../../Mods/OsuModTouchDevice.ts";
import {ReadingEvaluator} from "../Evaluators/Reading";
import type {OsuDifficultyHitObject} from "../OsuDifficultyHitObject";

/** Harmonic skill evaluating osu!standard visual reading difficulty, incorporating note density, approach preempt, and Hidden visibility. */
export class Reading extends HarmonicSkill {
    private readonly hasHiddenMod: boolean;
    private currentStrain: number = 0;
    private reducedNoteCount: number = 0;
    private reducedDuration?: number;

    /**
     * Initializes a reading skill and detects whether full-object {@link OsuModHidden} fade-out is active.
     *
     * @param mods - Mods active during difficulty calculation.
     */
    constructor(mods: Mod[]) {
        super(mods);
        this.hasHiddenMod = mods
            .filter(m => m instanceof OsuModHidden)
            .some(h => !h.onlyFadeApproachCircles);
    }

    /**
     * Estimates the number of difficult reading notes using a steeper logistic threshold (`midpoint = 1.15`, `steepness = 5`)
     * relative to the mean top-weighted note difficulty.
     *
     * @param difficultyValue - Aggregate reading difficulty value returned by {@link difficultyValue}.
     */
    public override countTopWeightedObjectDifficulties(difficultyValue: number): number {
        if (this.objectDifficulties.length === 0)
            return 0;

        if (this.objectWeightSum === 0)
            return 0;

        const consistentTopNote = difficultyValue / this.objectWeightSum;

        if (consistentTopNote === 0)
            return 0;

        return sum(this.objectDifficulties, d => logistic(
            d / consistentTopNote, 1.15, 5, 1.1
        ));
    }

    /** Decays and updates reading strain for `current` and tracks how many notes fall inside the initial 60-second ramp window. */
    protected override objectDifficultyOf(current: DifficultyHitObject): number {
        const skill_multiplier = 2.5;
        const reduced_difficulty_duration = 60000;

        const decay = this.strainDecay(current.deltaTime);

        this.currentStrain *= decay;
        this.currentStrain += this.calculateAdjustedDifficulty(current) * (1 - decay) * skill_multiplier;
        this.reducedDuration ??= current.startTime + reduced_difficulty_duration;

        if (current.startTime <= this.reducedDuration)
            this.reducedNoteCount++;

        return this.currentStrain;
    }

    /** Filters positive reading difficulties and logarithmically scales down the initial notes covered by the ramp window before harmonic aggregation. */
    protected override getTransformedDifficulties(difficulties: number[]): number[] {
        const reduced_difficulty_baseline = 0;

        difficulties = difficulties.filter(v => v > 0);

        for (let i = 0; i < Math.min(difficulties.length, this.reducedNoteCount); i++) {
            const scale = Math.log10(
                Interpolation.lerp(1, 10, clamp(i / this.reducedNoteCount, 0, 1))
            );
            difficulties[i] *= Interpolation.lerp(reduced_difficulty_baseline, 1, scale);
        }

        return difficulties;
    }

    /** Computes the exponential reading strain decay factor (`0.8^(ms / 1000)`) over `ms` milliseconds. */
    private strainDecay(ms: number): number {
        return pow(0.8, ms / 1000);
    }

    /** Evaluates {@link ReadingEvaluator} for `current` and applies TouchDevice, Magnetised, Relax, Autopilot, and overall-difficulty scaling. */
    private calculateAdjustedDifficulty(current: DifficultyHitObject): number {
        let difficulty = ReadingEvaluator.evaluateDifficultyOf(current, this.hasHiddenMod);

        if (this.mods.some(m => m instanceof OsuModTouchDevice))
            difficulty = pow(difficulty, 0.89);

        if (this.mods.some(m => m instanceof OsuModMagnetised)) {
            const magnetisedStrength = this.mods.find(m => m instanceof OsuModMagnetised)!.attractionStrength;
            difficulty *= 1 - magnetisedStrength;
        }

        if (this.mods.some(m => m instanceof OsuModRelax))
            difficulty *= 0.4;

        if (this.mods.some(m => m instanceof OsuModAutopilot))
            difficulty *= 0.1;

        difficulty *= 0.825 + pow(
            Math.max(0, (current as OsuDifficultyHitObject).overallDifficulty), 2.2
        ) / 1125;

        return difficulty;
    }
}