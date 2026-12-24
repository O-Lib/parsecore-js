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
import {Mod, type ModConstructor} from "./Mod";
import {ModDifficultyAdjust} from "./ModDifficultyAdjust";
import {ModHardRock} from "./ModHardRock";

/** Base class for the Easy (`EZ`) mod, halving core beatmap difficulty settings. */
export abstract class ModEasy extends Mod implements IApplicableToDifficulty {
    public override name = "Easy";
    public override acronym = "EZ";

    /** Multiplier applied to beatmap difficulty attributes (`0.5` as a 32-bit float). */
    protected static readonly adjust_ratio = toF32(0.5);

    public override get type(): ModType {
        return ModType.DifficultyReduction;
    }

    public override get incompatibleMods(): ModConstructor[] {
        return [ModHardRock, ModDifficultyAdjust];
    }

    public override get ranked(): boolean {
        return true;
    }

    /** Halves the beatmap's circle size, approach rate, and drain rate using {@link adjust_ratio}. */
    public applyToDifficulty(difficulty: BeatmapDifficulty) {
        difficulty.circleSize = difficulty.circleSize * ModEasy.adjust_ratio;
        difficulty.approachRate = difficulty.approachRate * ModEasy.adjust_ratio;
        difficulty.drainRate = difficulty.drainRate * ModEasy.adjust_ratio;
    }
}