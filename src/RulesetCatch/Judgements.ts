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

/** Default osu!catch judgement for fruits, capping at {@link HitResult.Great}. */
export class CatchJudgement extends Judgement {
    public override get maxResult(): HitResult {
        return HitResult.Great;
    }
}

/** Judgement for {@link Banana} objects, capping at {@link HitResult.LargeBonus} (and {@link HitResult.IgnoreMiss} on miss). */
export class BananaJudgement extends CatchJudgement {
    public override get maxResult(): HitResult {
        return HitResult.LargeBonus;
    }
}

/** Judgement for juice stream {@link Droplet} ticks, capping at {@link HitResult.LargeTickHit}. */
export class DropletJudgement extends CatchJudgement {
    public override get maxResult(): HitResult {
        return HitResult.LargeTickHit;
    }
}

/** Judgement for {@link TinyDroplet} sub-ticks, capping at {@link HitResult.SmallTickHit}. */
export class TinyDropletJudgement extends CatchJudgement {
    public override get maxResult(): HitResult {
        return HitResult.SmallTickHit;
    }
}