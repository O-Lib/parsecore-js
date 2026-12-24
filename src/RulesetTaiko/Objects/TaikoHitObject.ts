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
import {HitObject} from "../../Ruleset/Objects/HitObject";
import type {HitWindows} from "../../Ruleset/Score/HitWindows";
import {toF32} from "../../Utils/ConvertNumber";
import {TaikoJudgement} from "../Judgements";
import {TaikoHitWindows} from "../Score/TaikoHitWindows";

/** Base hit object for osu!taiko beatmaps, configured with {@link TaikoJudgement} and {@link TaikoHitWindows}. */
export abstract class TaikoHitObject extends HitObject {
    /** Default relative diameter of an osu!taiko hit object (`0.475` as a 32-bit float). */
    public static readonly default_size = toF32(0.475);

    /** Creates a {@link TaikoJudgement} for this object. */
    public override createJudgement(): Judgement {
        return new TaikoJudgement();
    }

    /** Creates {@link TaikoHitWindows} for judging hits on this object. */
    protected override createHitWindows(): HitWindows {
        return new TaikoHitWindows();
    }
}