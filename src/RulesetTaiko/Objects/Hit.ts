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

import {HitType} from "../../Enums/HitType";
import {HitSampleInfo} from "../../Parse/Audio";
import type {TaikoHitObject} from "./TaikoHitObject";
import {StrongNestedHitObject, TaikoStrongableHitObject} from "./TaikoStrongableHitObject";

/** Standard single-note osu!taiko hit (center / don or rim / kat), optionally strong. */
export class Hit extends TaikoStrongableHitObject {

    /**
     * Drum surface required to hit this note: {@link HitType.Rim} if its samples include a clap or whistle,
     * otherwise {@link HitType.Centre}.
     * Assigning a new value removes existing clap and whistle samples and appends a clap sample when set to {@link HitType.Rim}.
     */
    public get type(): HitType {
        return this.samples.some(
            s => s.name === HitSampleInfo.hit_clap || s.name === HitSampleInfo.hit_whistle
        ) ? HitType.Rim : HitType.Centre;
    }

    public set type(value: HitType) {
        if (this.type === value)
            return

        const isRim = value === HitType.Rim
        const samples = this.samples.filter(
            s => s.name !== HitSampleInfo.hit_clap && s.name !== HitSampleInfo.hit_whistle
        )

        if (isRim)
            samples.push(this.createHitSampleInfo(HitSampleInfo.hit_clap))

        super.samples = samples
    }

    /** Creates a {@link HitStrongNestedHit} anchored at `startTime` inheriting this hit's samples. */
    protected override createStrongNestedHit(startTime: number): StrongNestedHitObject {
        const strongNestedHit = new HitStrongNestedHit(this);
        strongNestedHit.startTime = startTime;
        strongNestedHit.samples = this.samples;

        return strongNestedHit;
    }
}

/** Nested bonus hit generated when a {@link Hit} is strong. */
export class HitStrongNestedHit extends StrongNestedHitObject {
    /**
     * Creates a strong nested hit for a {@link Hit} object.
     *
     * @param parent - Parent hit object.
     */
    constructor(parent: TaikoHitObject) {
        super(parent);
    }
}