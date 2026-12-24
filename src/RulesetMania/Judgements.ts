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

/** Standard osu!mania judgement allowing results from {@link HitResult.Miss} up to {@link HitResult.Perfect}. */
export class ManiaJudgement extends Judgement {
}

/** Judgement for a {@link HoldNoteBody}, awarding no hit score when held ({@link HitResult.IgnoreHit}) and breaking combo when released early ({@link HitResult.ComboBreak}). */
export class HoldNoteBodyJudgement extends ManiaJudgement {
    /** Returns {@link HitResult.ComboBreak} when the hold body is dropped. */
    public override get minResult(): HitResult {
        return HitResult.ComboBreak;
    };

    /** Returns {@link HitResult.IgnoreHit} since holding the body awards no separate accuracy judgement. */
    public override get maxResult(): HitResult {
        return HitResult.IgnoreHit;
    }
}