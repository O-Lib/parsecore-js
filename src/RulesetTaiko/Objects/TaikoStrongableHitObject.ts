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

import {HitSampleInfo} from "../../Parse/Audio";
import type {Judgement} from "../../Ruleset/Judgements";
import {HitWindows} from "../../Ruleset/Score/HitWindows";
import {TaikoStrongJudgement} from "../Judgements";
import {TaikoHitObject} from "./TaikoHitObject";

/** Base osu!taiko hit object that can be marked as strong (large note) via a finish hit sample. */
export abstract class TaikoStrongableHitObject extends TaikoHitObject {
    /**
     * Whether this object is a strong (large) hit, determined by the presence of a {@link HitSampleInfo.hit_finish} sample.
     * Assigning a new value adds or removes the finish sample in {@link samples}.
     */
    public get isStrong(): boolean {
        return this.samples.some(s => s.name === HitSampleInfo.hit_finish);
    }

    public set isStrong(value: boolean) {
        if (this.isStrong === value)
            return;

        if (value)
            this.samples.push(this.createHitSampleInfo(HitSampleInfo.hit_finish));
        else
            this.samples = this.samples.filter(s => s.name !== HitSampleInfo.hit_finish);
    }

    /**
     * Creates the nested bonus hit object spawned when this object is strong.
     *
     * @param startTime - Timestamp at which the strong nested hit occurs, in milliseconds.
     */
    protected abstract createStrongNestedHit(startTime: number): StrongNestedHitObject;

    /** Populates base nested objects and appends a strong nested hit at {@link getEndTime} when {@link isStrong} is `true`. */
    protected override createNestedHitObjects() {
        super.createNestedHitObjects();

        if (this.isStrong)
            this.addNested(this.createStrongNestedHit(this.getEndTime()));
    }
}

/** Base nested hit object representing the secondary bonus hit of a strong osu!taiko object. */
export abstract class StrongNestedHitObject extends TaikoHitObject {
    /** Parent osu!taiko hit object that owns this strong nested hit. */
    public readonly parent: TaikoHitObject;

    /**
     * Creates a strong nested hit associated with a parent object.
     *
     * @param parent - Owning osu!taiko hit object.
     */
    protected constructor(
        parent: TaikoHitObject
    ) {
        super();
        this.parent = parent;
    }

    /** Creates a {@link TaikoStrongJudgement} awarding bonus score for strong hits. */
    public override createJudgement(): Judgement {
        return new TaikoStrongJudgement();
    }

    /** Returns empty hit windows, as strong nested hits inherit timing evaluation from their parent. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }
}