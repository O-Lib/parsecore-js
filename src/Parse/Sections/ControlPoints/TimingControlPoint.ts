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

import {clamp} from "../../../Utils/MathUtils";
import {TimeSignature} from "../../Timing/TimeSignature";
import {ControlPoint} from "./ControlPoint";

/** Uninherited timing control point defining beat duration (BPM), time signature, and barline behavior. */
export class TimingControlPoint extends ControlPoint {
    /** Frozen fallback instance with a `1000` ms beat length (60 BPM) and 4/4 time signature. */
    public static readonly default = Object.freeze(new TimingControlPoint()) as TimingControlPoint;

    private _beatLength = 1000;

    /** Musical time signature active from this timing point onward. */
    public timeSignature = TimeSignature.quadruple;
    /** Whether to omit the first barline at this timing point (used in osu!taiko and osu!mania). */
    public omitFirstBarLine = false;

    /**
     * Duration of a single beat in milliseconds.
     * Assigning a new value clamps it to `[6, 60000]` ms (1–10,000 BPM).
     */
    public get beatLength(): number {
        return this._beatLength;
    }

    public set beatLength(value: number) {
        this._beatLength = clamp(value, 6, 60000);
    }

    /** Tempo in beats per minute (`60000 / beatLength`). */
    public get bpm(): number {
        return 60000 / this.beatLength;
    }

    /** Always returns `false` because timing points reset beat phase and are never considered redundant. */
    public override isRedundant(_controlPoint?: ControlPoint): boolean {
        return false;
    }

    public override copyFrom(other: ControlPoint) {
        this.timeSignature = (other as TimingControlPoint).timeSignature;
        this.omitFirstBarLine = (other as TimingControlPoint).omitFirstBarLine;
        this.beatLength = (other as TimingControlPoint).beatLength;

        super.copyFrom(other);
    }
}
