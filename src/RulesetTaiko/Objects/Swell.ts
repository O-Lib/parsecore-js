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

import type {HasDuration} from "../../Interfaces/HitObjects/HasDuration";
import {IgnoreJudgement, type Judgement} from "../../Ruleset/Judgements";
import {HitWindows} from "../../Ruleset/Score/HitWindows";
import {SwellJudgement} from "../Judgements";
import {TaikoHitObject} from "./TaikoHitObject";

/** osu!taiko swell (spinner equivalent) requiring a target number of alternating hits before it ends. */
export class Swell extends TaikoHitObject implements HasDuration {
    /** Duration of the swell, in milliseconds. */
    public duration: number = 0;
    /** Number of alternating hits required to complete the swell (defaults to `10`). */
    public requiredHits: number = 10;

    /**
     * End timestamp of the swell (`startTime + duration`), in milliseconds.
     * Assigning a new value updates {@link duration} relative to {@link startTime}.
     */
    public get endTime(): number {
        return this.startTime + this.duration;
    }

    public set endTime(value: number) {
        this.duration = value - this.startTime;
    }

    /** Creates a {@link SwellJudgement} awarding large bonus score upon completion. */
    public override createJudgement(): Judgement {
        return new SwellJudgement();
    }

    /** Spawns {@link requiredHits} {@link SwellTick} objects at {@link startTime} with this swell's samples. */
    protected override createNestedHitObjects() {
        super.createNestedHitObjects();

        for (let i = 0; i < this.requiredHits; i++) {
            const swellTick = new SwellTick();
            swellTick.startTime = this.startTime;
            swellTick.samples = this.samples;

            this.addNested(swellTick)
        }
    }

    /** Returns empty hit windows, as swell completion is judged by hit count within its duration. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }
}

/** Non-scoring nested tick representing a single required input toward completing a {@link Swell}. */
export class SwellTick extends TaikoHitObject {
    /** Returns an {@link IgnoreJudgement}, as individual swell hits are not scored independently. */
    public override createJudgement(): Judgement {
        return new IgnoreJudgement();
    }

    /** Returns empty hit windows. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }
}