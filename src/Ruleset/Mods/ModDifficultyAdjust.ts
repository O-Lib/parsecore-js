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


import {ModType} from "../../Enums/ModType";
import type {IApplicableToDifficulty} from "../../Interfaces/IApplicableToDifficulty";
import type {BeatmapDifficulty} from "../../Parse/Sections/BeatmapDifficulty";
import {toF32} from "../../Utils/ConvertNumber";
import {clamp} from "../../Utils/MathUtils";
import {Mod, type ModConstructor} from "./Mod";
import {ModEasy} from "./ModEasy";
import {ModHardRock} from "./ModHardRock";

/** Base class for the Difficulty Adjust (`DA`) mod, overriding a beatmap's difficulty attributes directly. */
export abstract class ModDifficultyAdjust extends Mod implements IApplicableToDifficulty {
    /** Backing value for {@link drainRate}, stored as a clamped 32-bit float when set. */
    protected _drainRate?: number;
    /** Backing value for {@link overallDifficulty}, stored as a clamped 32-bit float when set. */
    protected _overallDifficulty?: number;

    public override name = "Difficulty Adjust";
    public override acronym = "DA";
    public override description = "Override a beatmap's difficulty settings.";

    /**
     * Custom HP drain rate override, or `undefined` to keep the beatmap's original value.
     * Assigned numbers are narrowed to `float32` and clamped to `[0, 11]`.
     */
    public get drainRate(): number | undefined {
        return this._drainRate;
    }

    public set drainRate(value: number | undefined) {
        this._drainRate = value === undefined
            ? undefined
            : clamp(toF32(value), 0, 11);
    }

    /**
     * Custom overall difficulty override, or `undefined` to keep the beatmap's original value.
     * Assigned numbers are narrowed to `float32` and clamped to `[0, 11]`.
     */
    public get overallDifficulty(): number | undefined {
        return this._overallDifficulty;
    }

    public set overallDifficulty(value: number | undefined) {
        this._overallDifficulty = value === undefined
            ? undefined
            : clamp(toF32(value), 0, 11);
    }

    public get type(): ModType {
        return ModType.Conversion;
    }

    public override get incompatibleMods(): ModConstructor[] {
        return [ModEasy, ModHardRock];
    }

    /** Copies {@link drainRate} and {@link overallDifficulty} overrides from another instance of the same mod class. */
    public override copyFrom(source: Mod) {
        super.copyFrom(source);
        const da = source as ModDifficultyAdjust;
        this._drainRate = da._drainRate;
        this._overallDifficulty = da._overallDifficulty;
    }

    /** Checks whether `other` has the same concrete mod class and identical {@link drainRate} and {@link overallDifficulty} values. */
    public override equals(other: Mod): boolean {
        if (!super.equals(other))
            return false;

        const da = other as ModDifficultyAdjust;
        return this.drainRate === da.drainRate && this.overallDifficulty === da.overallDifficulty;
    }

    /** Overwrites `difficulty.drainRate` and `difficulty.overallDifficulty` with any configured overrides. */
    public applyToDifficulty(difficulty: BeatmapDifficulty) {
        if (this.drainRate !== undefined)
            difficulty.drainRate = this.drainRate;

        if (this.overallDifficulty !== undefined)
            difficulty.overallDifficulty = this.overallDifficulty;
    }
}