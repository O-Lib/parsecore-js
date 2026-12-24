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

import {pow} from "../../../Utils/DiffUtils";
import type {Mod} from "../../Mods/Mod";
import type {DifficultyHitObject} from "../DifficultyHitObject";
import {StrainSkill} from "./StrainSkill";

/** {@link StrainSkill} specialization where strain decays exponentially over time between objects before adding each object's scaled contribution. */
export abstract class StrainDecaySkill extends StrainSkill {
    /** Constant multiplier applied to each object's raw {@link strainValueOf} contribution. */
    protected readonly abstract skillMultiplier: number;
    /** Exponential decay base per second (`strain *= strainDecayBase ^ (ms / 1000)`). */
    protected readonly abstract strainDecayBase: number;
    /** Running strain accumulated up to the most recently processed hit object. */
    protected currentStrain: number = 0;

    /**
     * Initializes a strain-decay skill with the active mods.
     *
     * @param mods - Mods active during difficulty calculation.
     */
    protected constructor(mods: Mod[]) {
        super(mods);
    }

    /**
     * Evaluates the unscaled strain added by a single hit object before {@link skillMultiplier} is applied.
     *
     * @param current - Difficulty hit object to evaluate.
     */
    protected abstract strainValueOf(current: DifficultyHitObject): number

    /** Decays {@link currentStrain} from the previous object's start time to the new section boundary `time`. */
    protected override calculateInitialStrain(time: number, current: DifficultyHitObject): number {
        return this.currentStrain * this.strainDecay(time - current.previous()!.startTime);
    }

    /** Decays {@link currentStrain} over `current.deltaTime`, adds `strainValueOf(current) * skillMultiplier`, and returns the updated strain. */
    protected override strainValueAt(current: DifficultyHitObject): number {
        this.currentStrain *= this.strainDecay(current.deltaTime)
        this.currentStrain += this.strainValueOf(current) * this.skillMultiplier

        return this.currentStrain
    }

    private strainDecay(ms: number): number {
        return pow(this.strainDecayBase, ms / 1000)
    }
}