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

import {applyRateAdjust, type IManiaRateAdjust} from "../../Interfaces/IManiaRateAdjust";
import {ModHalfTime} from "../../Ruleset/Mods/ModHalfTime";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import {toInt} from "../../Utils/ConvertNumber";

/** osu!mania Half Time (`HT`) mod, slowing playback without pitch change, scaling note hit windows, and adjusting score multiplier. */
export class ManiaModHalfTime extends ModHalfTime implements IManiaRateAdjust {
    /** Score multiplier scaled from {@link speedChange} truncated to tenths: `1 + (rate - 1) / 5` when `speedChange >= 1`, or `0.6 + (rate - 1)` otherwise. */
    public override get scoreMultiplier(): number {
        let value = toInt(this.speedChange * 10) / 10;
        value -= 1;

        if (this.speedChange >= 1)
            return 1 + value / 5;

        return 0.6 + value;
    }

    /** Propagates {@link speedChange} onto the hit windows of mania notes and hold note heads/tails via {@link applyRateAdjust}. */
    applyToHitObject(hitObject: HitObject) {
        applyRateAdjust(this, hitObject);
    }
}