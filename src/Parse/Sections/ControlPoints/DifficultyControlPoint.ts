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

/** Control point governing slider velocity multiplier and slider tick generation from its timestamp onward. */
export class DifficultyControlPoint extends ControlPoint {
    /** Frozen fallback instance with default slider velocity (`1`) and tick generation enabled. */
    public static readonly default = Object.freeze(new DifficultyControlPoint()) as DifficultyControlPoint;

    private _sliderVelocityMin = 0.1;
    private _sliderVelocity = 1;

    /** Whether sliders starting under this control point generate slider ticks. */
    public generateTicks = true;

    /** Lower clamp bound applied when assigning {@link sliderVelocity} (defaults to `0.1`; lowered to `0.01` for taiko/mania scroll speed encoding). */
    public get sliderVelocityMin(): number {
        return this._sliderVelocityMin;
    }

    public set sliderVelocityMin(value: number) {
        this._sliderVelocityMin = value;
    }

    /**
     * Relative slider velocity multiplier.
     * Assigning a new value clamps it between {@link sliderVelocityMin} and `10`.
     */
    public get sliderVelocity(): number {
        return this._sliderVelocity;
    }

    public set sliderVelocity(value: number) {
        this._sliderVelocity = clamp(value, this.sliderVelocityMin, 10);
    }

    /** Returns `true` when `controlPoint` is a {@link DifficultyControlPoint} with identical {@link generateTicks} and {@link sliderVelocity}. */
    public override isRedundant(controlPoint?: ControlPoint): boolean {
        return (
            controlPoint instanceof DifficultyControlPoint &&
            this.generateTicks === controlPoint.generateTicks &&
            this.sliderVelocity === controlPoint.sliderVelocity
        );
    }

    public override copyFrom(other: ControlPoint) {
        this.sliderVelocityMin = (other as DifficultyControlPoint).sliderVelocityMin;
        this.sliderVelocity = (other as DifficultyControlPoint).sliderVelocity;
        this.generateTicks = (other as DifficultyControlPoint).generateTicks;

        super.copyFrom(other);
    }
}
