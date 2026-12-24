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

import type {IApplicableToHitObject} from "../../Interfaces/IApplicableToHitObject";
import {ModEasy} from "../../Ruleset/Mods/ModEasy";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import {HoldNote} from "../Objects/HoldNote";
import {Note} from "../Objects/Note";
import type {ManiaHitWindows} from "../Score/ManiaHitWindows";

/** osu!mania Easy (`EZ`) mod, widening hit windows by `1.4x`, halving base difficulty settings, and applying a `0.5x` score multiplier. */
export class ManiaModEasy extends ModEasy implements IApplicableToHitObject {
    /** Difficulty multiplier (`1 / 1.4`) applied to mania hit windows, widening them by 40%. */
    public static readonly hit_window_difficulty_multiplier = 1 / 1.4;

    public override description = "More forgiving HP drain, less accuracy required, and extra lives!";

    /** Fixed `0.5x` score multiplier for osu!mania Easy. */
    public override get scoreMultiplier(): number {
        return 0.5;
    }

    /**
     * Applies {@link hit_window_difficulty_multiplier} to a {@link Note} or both the head and tail of a {@link HoldNote}.
     *
     * @param hitObject - Hit object to update; non-mania objects are ignored.
     */
    public applyToHitObject(hitObject: HitObject) {
        if (hitObject instanceof Note)
            (hitObject.hitWindows as ManiaHitWindows).difficultyMultiplier =
                ManiaModEasy.hit_window_difficulty_multiplier;

        else if (hitObject instanceof HoldNote) {
            if (hitObject.head)
                (hitObject.head.hitWindows as ManiaHitWindows).difficultyMultiplier =
                    ManiaModEasy.hit_window_difficulty_multiplier

            if (hitObject.tail)
                (hitObject.tail?.hitWindows as ManiaHitWindows).difficultyMultiplier =
                    ManiaModEasy.hit_window_difficulty_multiplier
        }
    }
}