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
import {ModEasy} from "./ModEasy";

/** Base class for the Hard Rock (`HR`) mod, scaling up beatmap difficulty settings. */
export abstract class ModHardRock extends Mod implements IApplicableToDifficulty {
    public override name = "Hard Rock";
    public override acronym = "HR";
    public override description = "Everything just got a bit harder...";

    /** Multiplier applied to beatmap difficulty attributes (`1.4` as a 32-bit float). */
    protected static readonly adjust_ratio = toF32(1.4);

    public get type(): ModType {
        return ModType.DifficultyIncrease;
    }

    public override get incompatibleMods(): ModConstructor[] {
        return [ModEasy, ModDifficultyAdjust];
    }

    public override get ranked(): boolean {
        return true;
    }

    /** Scales the beatmap's drain rate by {@link adjust_ratio}, capped at `10`. */
    public applyToDifficulty(difficulty: BeatmapDifficulty) {
        difficulty.drainRate = Math.min(difficulty.drainRate * ModHardRock.adjust_ratio, 10);
    }
}