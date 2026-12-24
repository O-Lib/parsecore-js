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
import {ControlPoint} from "./ControlPoint";

/** Control point governing visual and scrolling effects such as kiai time and scroll speed. */
export class EffectControlPoint extends ControlPoint {
    /** Frozen fallback instance with kiai mode disabled and scroll speed `1`. */
    public static readonly default = Object.freeze(new EffectControlPoint()) as EffectControlPoint;

    private _scrollSpeed = 1;

    /** Whether kiai time visual effects are active. */
    public kiaiMode = false;

    /**
     * Scroll speed multiplier used by scrolling rulesets (osu!taiko and osu!mania).
     * Assigning a new value clamps it to `[0.01, 10]`.
     */
    public get scrollSpeed(): number {
        return this._scrollSpeed;
    }

    public set scrollSpeed(value: number) {
        this._scrollSpeed = clamp(value, 0.01, 10);
    }

    /** Returns `true` when `controlPoint` is an {@link EffectControlPoint} with identical {@link kiaiMode} and {@link scrollSpeed}. */
    public override isRedundant(controlPoint?: ControlPoint): boolean {
        return controlPoint instanceof EffectControlPoint
            && this.kiaiMode === controlPoint.kiaiMode
            && this.scrollSpeed === controlPoint.scrollSpeed;
    }

    public override copyFrom(other: ControlPoint) {
        this.kiaiMode = (other as EffectControlPoint).kiaiMode;
        this.scrollSpeed = (other as EffectControlPoint).scrollSpeed;

        super.copyFrom(other);
    }
}