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
import {ManiaJudgement} from "../Judgements";
import {ManiaHitObject} from "./ManiaHitObject";

/** Single-tap osu!mania hit object placed in a key column. */
export class Note extends ManiaHitObject {
    /** Returns a {@link ManiaJudgement} for this note. */
    public override createJudgement(): Judgement {
        return new ManiaJudgement();
    }
}

/** Leading tap note at the start of a {@link HoldNote}. */
export class HeadNote extends Note {
}

/** Release note at the end of a {@link HoldNote}. */
export class TailNote extends Note {
}