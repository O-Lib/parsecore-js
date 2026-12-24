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

import {inspect} from "node:util";
import {HitResult} from "./Score/HitResult";

/** Describes the minimum and maximum {@link HitResult} outcomes achievable for a hit object. */
export class Judgement {
    /**
     * Worst result awarded when this object is missed or ignored, derived from {@link maxResult}:
     * bonus, ignored, and slider tail judgements resolve to {@link HitResult.IgnoreMiss},
     * ticks resolve to their matching tick-miss result, and standard judgements resolve to {@link HitResult.Miss}.
     */
    public get minResult(): HitResult {
        switch (this.maxResult) {
            case HitResult.SmallBonus:
            case HitResult.LargeBonus:
            case HitResult.IgnoreHit:
            case HitResult.SliderTailHit:
                return HitResult.IgnoreMiss;

            case HitResult.SmallTickHit:
                return HitResult.SmallTickMiss;

            case HitResult.LargeTickHit:
                return HitResult.LargeTickMiss;

            default:
                return HitResult.Miss;
        }
    }

    /** Best {@link HitResult} achievable for this object. */
    public get maxResult(): HitResult {
        return HitResult.Perfect;
    }

    [inspect.custom](): string {
        return `MaxResult: ${HitResult[this.maxResult]}`;
    }
}

/** Judgement for non-scoring objects whose outcomes are {@link HitResult.IgnoreHit} and {@link HitResult.IgnoreMiss}. */
export class IgnoreJudgement extends Judgement {
    public override get maxResult(): HitResult {
        return HitResult.IgnoreHit;
    }
}