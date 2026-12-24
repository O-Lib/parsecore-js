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

import {ModType} from "../../Enums/ModType";
import {clamp, roundHalfEven} from "../../Utils/MathUtils";
import {ModRateAdjust} from "./ModRateAdjust";

/** Base class for the Half Time (`HT`) mod, slowing down beatmap playback without changing audio pitch. */
export abstract class ModHalfTime extends ModRateAdjust {
    private _speedChange = 0.75;
    public override name = "Half Time";
    public override acronym = "HT";
    public override description = "Less zoom...";

    public override get type(): ModType {
        return ModType.DifficultyReduction;
    }

    /** Ranked only when {@link speedChange} is set to its default value of `0.75`. */
    public override get ranked(): boolean {
        return this.speedChange === 0.75;
    }

    /**
     * Playback speed multiplier, defaulting to `0.75`.
     * Assigned values are clamped to `[0.5, 0.99]` and rounded to two decimal places using round-half-to-even.
     */
    public get speedChange(): number {
        return this._speedChange;
    }

    public set speedChange(value: number) {
        const clamped = clamp(value, 0.5, 0.99);
        this._speedChange = roundHalfEven(Number(`${Number(clamped.toPrecision(15))}e2`)) / 100;
    }
}