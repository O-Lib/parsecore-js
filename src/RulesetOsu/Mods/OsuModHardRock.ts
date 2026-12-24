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
import type {BeatmapDifficulty} from "../../Parse/Sections/BeatmapDifficulty";
import {ModHardRock} from "../../Ruleset/Mods/ModHardRock";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import {toF32} from "../../Utils/ConvertNumber";
import {OsuHitObjectGenerationUtils} from "../../Utils/OsuHitObjectGenerationUtils";
import type {OsuHitObject} from "../Objects/OsuHitObject";

/** osu!standard Hard Rock (`HR`) mod, flipping hit objects vertically and scaling up difficulty settings. */
export class OsuModHardRock extends ModHardRock implements IApplicableToHitObject {
    public override get scoreMultiplier(): number {
        return 1.09;
    }

    /** Mirrors `hitObject` vertically across the osu!standard playfield in place. */
    public applyToHitObject(hitObject: HitObject) {
        OsuHitObjectGenerationUtils.reflectVerticallyAlongPlayfield((hitObject as OsuHitObject));
    }

    /** Scales drain rate, overall difficulty, and approach rate by `1.4` and circle size by `1.3` (using `float32` scaling), capping each attribute at `10`. */
    public override applyToDifficulty(difficulty: BeatmapDifficulty) {
        super.applyToDifficulty(difficulty);

        difficulty.overallDifficulty = Math.min(difficulty.overallDifficulty * OsuModHardRock.adjust_ratio, 10);
        difficulty.circleSize = Math.min(difficulty.circleSize * toF32(1.3), 10);
        difficulty.approachRate = Math.min(difficulty.approachRate * OsuModHardRock.adjust_ratio, 10);
    }
}