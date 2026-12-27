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
import {Hit} from "../../Objects/Hit";
import {ReadingEvaluator} from "../Evaluators/ReadingEvaluator";
import type {TaikoDifficultyHitObject} from "../Preprocessing/TaikoDifficultyHitObject";
import {GeometricSeries} from "../../../Ruleset/Difficulty/Aggregation.ts";

/** Strain-decay skill measuring osu!taiko high-scroll-speed reading difficulty via {@link ReadingEvaluator}. */
export class Reading extends StrainDecaySkill {
    private _currentStrain: number = 0;

    protected override skillMultiplier = 1;
    protected override strainDecayBase = 0.4;

    /**
     * Initializes the reading skill with the active mods.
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
     * Computes reading strain for `current`, returning `0` for non-{@link Hit} objects.
     * Decays an internal rolling strain by a logistic factor of the note's mono-streak index
     * (easing reading strain across long single-color runs) and `strainDecayBase`, then adds
     * {@link ReadingEvaluator.evaluateDifficultyOf} scaled by `skillMultiplier`.
     *
     * @param current - Taiko difficulty hit object to evaluate.
     */
    protected override strainValueOf(current: DifficultyHitObject): number {
        if (!(current.baseObject instanceof Hit))
            return 0;

        const taikoObject = current as TaikoDifficultyHitObject;
        const index = taikoObject.colourData.getMonoStreakIndex(taikoObject);

        this._currentStrain *= logistic(index, 4, -1 / 25, 0.5) + 0.5;
        this._currentStrain *= this.strainDecayBase;
        this._currentStrain += ReadingEvaluator.evaluateDifficultyOf(taikoObject) * this.skillMultiplier;

        return this._currentStrain;
    }
}