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

import type {HitObject} from "../Ruleset/Objects/HitObject";
import {HoldNote} from "../RulesetMania/Objects/HoldNote";
import {Note} from "../RulesetMania/Objects/Note";
import type {ManiaHitWindows} from "../RulesetMania/Score/ManiaHitWindows";
import type {IApplicableToHitObject} from "./IApplicableToHitObject";

/** osu!mania rate-adjusting mod that propagates its playback speed multiplier onto note hit windows. */
export interface IManiaRateAdjust extends IApplicableToHitObject {
    /** Playback rate multiplier applied to osu!mania note and hold note hit windows. */
    readonly speedChange: number;
}

/**
 * Copies {@link IManiaRateAdjust.speedChange} onto the {@link ManiaHitWindows} of a mania {@link Note}
 * or both the head and tail of a {@link HoldNote}.
 *
 * @param mod - Rate-adjusting mod supplying the speed multiplier.
 * @param hitObject - Target hit object; non-mania note objects are ignored.
 */
export function applyRateAdjust(mod: IManiaRateAdjust, hitObject: HitObject): void {
    if (hitObject instanceof Note)
        (hitObject.hitWindows as ManiaHitWindows).speedMultiplier = mod.speedChange;

    else if (hitObject instanceof HoldNote) {
        if (hitObject.head)
            (hitObject.head.hitWindows as ManiaHitWindows).speedMultiplier = mod.speedChange

        if (hitObject.tail)
            (hitObject.tail.hitWindows as ManiaHitWindows).speedMultiplier = mod.speedChange
    }
}