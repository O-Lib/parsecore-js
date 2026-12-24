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
import {sum} from "../../../Utils/Array";
import {pow, reverseLerp} from "../../../Utils/DiffUtils";
import {clamp} from "../../../Utils/MathUtils";
import {OsuModAutopilot} from "../../Mods/OsuModAutopilot";
import {OsuModDeflate} from "../../Mods/OsuModDeflate";
import {OsuModFlashlight} from "../../Mods/OsuModFlashlight";
import {OsuModMagnetised} from "../../Mods/OsuModMagnetised";
import {OsuModRelax} from "../../Mods/OsuModRelax";
import {OsuModTouchDevice} from "../../Mods/OsuModTouchDevice";
import {FlashlightEvaluator} from "../Evaluators/Flashlight";
import type {OsuDifficultyHitObject} from "../OsuDifficultyHitObject";

/** Fixed-section strain skill evaluating osu!standard Flashlight difficulty. */
export class Flashlight extends StrainSkill {
    private currentStrain: number = 0;

    /**
     * Initializes a Flashlight strain skill.
     *
     * @param mods - Mods active during difficulty calculation.
     * @param totalObjects - Total number of hit objects in the beatmap, used for length scaling in {@link difficultyValue}.
     */
    constructor(
        mods: Mod[],
        private readonly totalObjects: number
    ) {
        super(mods);
    }

    /**
     * Converts a Flashlight difficulty rating into base performance points (`25 * difficulty^2`).
     *
     * @param difficulty - Flashlight difficulty rating.
     */
    public static difficultyToPerformance(difficulty: number): number {
        return 25 * pow(difficulty, 2);
    }

    /** Sums all section strain peaks without rank decay and scales the total upward by beatmap object count up to 400 objects. */
    public override get difficultyValue(): number {
        let difficultyValue = sum(this.getCurrentStrainPeaks());
        difficultyValue *= 0.7 + 0.1 * Math.min(1, this.totalObjects / 200) +
            (this.totalObjects > 200 ? 0.2 * Math.min(1, (this.totalObjects - 200) / 200) : 0);

        return difficultyValue;
    }

    /** Decays current Flashlight strain from the previous object's start time to the section boundary `time`. */
    protected override calculateInitialStrain(time: number, current: DifficultyHitObject): number {
        return this.currentStrain * this.strainDecay(time - (current.previous()?.startTime ?? 0));
    }

    /** Updates and returns Flashlight strain for `current`, or `0` when {@link OsuModFlashlight} is not active. */
    protected override strainValueAt(current: DifficultyHitObject): number {
        const skill_multiplier = 0.058;

        if (!this.mods.some(m => m instanceof OsuModFlashlight))
            return 0;

        this.currentStrain *= this.strainDecay(current.deltaTime);
        this.currentStrain += this.calculateAdjustedDifficulty(current) * skill_multiplier;

        return this.currentStrain;
    }

    /** Computes the exponential Flashlight strain decay factor (`0.15^(ms / 1000)`) over `ms` milliseconds. */
    private strainDecay(ms: number): number {
        return pow(0.15, ms / 1000);
    }

    /** Evaluates {@link FlashlightEvaluator} for `current` and applies TouchDevice, Magnetised, Deflate, Relax, Autopilot, and overall-difficulty adjustments. */
    private calculateAdjustedDifficulty(current: DifficultyHitObject): number {
        let difficulty = FlashlightEvaluator.evaluateDifficultyOf(current, this.mods);

        if (this.mods.some(m => m instanceof OsuModTouchDevice))
            difficulty = pow(difficulty, 0.9);

        if (this.mods.some(m => m instanceof OsuModMagnetised)) {
            const magnetisedStrength = this.mods.find(m => m instanceof OsuModMagnetised)!.attractionStrength;
            difficulty *= 1 - magnetisedStrength;
        }

        if (this.mods.some(m => m instanceof OsuModDeflate)) {
            const deflateInitialScale = this.mods.find(m => m instanceof OsuModDeflate)!.startScale;
            difficulty *= clamp(reverseLerp(deflateInitialScale, 11, 1), 0.1, 1);
        }

        if (this.mods.some(m => m instanceof OsuModRelax))
            difficulty *= 0.7;

        if (this.mods.some(m => m instanceof OsuModAutopilot))
            difficulty *= 0.4;

        difficulty *= 0.985 + pow(
            Math.max(0, (current as OsuDifficultyHitObject).overallDifficulty), 2
        ) / 4000;

        return difficulty;
    }
}