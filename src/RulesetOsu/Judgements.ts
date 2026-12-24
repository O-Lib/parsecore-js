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

/** Standard osu!standard judgement whose maximum result is {@link HitResult.Great}. */
export class OsuJudgement extends Judgement {
    public override get maxResult(): HitResult {
        return HitResult.Great;
    }
}

/** Non-scoring osu!standard judgement whose maximum result is {@link HitResult.IgnoreHit}. */
export class OsuIgnoreJudgement extends OsuJudgement {
    public override get maxResult(): HitResult {
        return HitResult.IgnoreHit;
    }
}

/** Judgement for slider ticks (and classic slider heads), awarding up to {@link HitResult.LargeTickHit}. */
export class SliderTickJudgement extends OsuJudgement {
    public override get maxResult(): HitResult {
        return HitResult.LargeTickHit;
    }
}

/** Judgement for slider repeat points and slider ends, awarding up to {@link HitResult.LargeTickHit}. */
export class SliderEndJudgement extends OsuJudgement {
    public override get maxResult(): HitResult {
        return HitResult.LargeTickHit;
    }
}

/** Classic-mode judgement for slider tails, awarding up to {@link HitResult.SmallTickHit}. */
export class LegacyTailJudgement extends OsuJudgement {
    public override get maxResult(): HitResult {
        return HitResult.SmallTickHit;
    }
}

/** Modern judgement for slider tails, awarding up to {@link HitResult.SliderTailHit}. */
export class TailJudgement extends SliderEndJudgement {
    public override get maxResult(): HitResult {
        return HitResult.SliderTailHit;
    }
}

/** Judgement for standard spinner rotation ticks, awarding up to {@link HitResult.SmallBonus}. */
export class SpinnerTickJudgement extends OsuJudgement {
    public override get maxResult(): HitResult {
        return HitResult.SmallBonus;
    }
}

/** Judgement for extra spinner rotations past the bonus threshold, awarding up to {@link HitResult.LargeBonus}. */
export class SpinnerBonusTickJudgement extends SpinnerTickJudgement {
    public override get maxResult(): HitResult {
        return HitResult.LargeBonus;
    }
}