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

import type {Judgement} from "../../Ruleset/Judgements";
import {DropletJudgement, TinyDropletJudgement} from "../Judgements";
import {PalpableCatchHitObject} from "./PalpableCatchHitObject";

/** Large droplet spawned at slider ticks along a {@link JuiceStream}, counting toward combo and awarding {@link HitResult.LargeTickHit}. */
export class Droplet extends PalpableCatchHitObject {
    /** Creates a {@link DropletJudgement} awarding {@link HitResult.LargeTickHit}. */
    public override createJudgement(): Judgement {
        return new DropletJudgement();
    }
}

/** Small filler droplet spawned between {@link JuiceStream} ticks, contributing to accuracy ({@link HitResult.SmallTickHit}) without increasing combo or triggering hyperdashes. */
export class TinyDroplet extends Droplet {
    /** Creates a {@link TinyDropletJudgement} awarding {@link HitResult.SmallTickHit}. */
    public override createJudgement(): Judgement {
        return new TinyDropletJudgement();
    }
}