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

import {Judgement} from "../Ruleset/Judgements";
import {HitResult} from "../Ruleset/Score/HitResult";

/** Default judgement for osu!taiko notes, with a maximum outcome of {@link HitResult.Great}. */
export class TaikoJudgement extends Judgement {
    public override get maxResult(): HitResult {
        return HitResult.Great;
    }
}

/** Judgement for the nested bonus hit of a strong osu!taiko object, awarding up to {@link HitResult.LargeBonus}. */
export class TaikoStrongJudgement extends TaikoJudgement {
    public override get maxResult(): HitResult {
        return HitResult.LargeBonus;
    }
}

/** Judgement for individual drum roll ticks, awarding up to {@link HitResult.SmallBonus}. */
export class DrumRollTickJudgement extends TaikoJudgement {
    public override get maxResult(): HitResult {
        return HitResult.SmallBonus;
    }
}

/** Judgement for completing a swell, awarding up to {@link HitResult.LargeBonus}. */
export class SwellJudgement extends TaikoJudgement {
    public override get maxResult(): HitResult {
        return HitResult.LargeBonus;
    }
}