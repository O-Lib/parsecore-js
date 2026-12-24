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

import type {HasColumn} from "../../Interfaces/HitObjects/HasColumn";
import type {HasXPosition} from "../../Interfaces/HitObjects/HasXPosition";
import {HitObject} from "../../Ruleset/Objects/HitObject";
import type {HitWindows} from "../../Ruleset/Score/HitWindows";
import {toInt} from "../../Utils/ConvertNumber";
import {ManiaHitWindows} from "../Score/ManiaHitWindows";

/** Base hit object for osu!mania, positioned in a zero-based key column and judged with {@link ManiaHitWindows}. */
export class ManiaHitObject extends HitObject implements HasColumn, HasXPosition {
    private _column: number = 0;

    /** Zero-based key column index where this object appears. */
    public get column(): number {
        return this._column
    }

    public set column(value: number) {
        this._column = value
    }

    /**
     * Horizontal position alias mapped directly to {@link column}.
     * Assigning a value truncates it to a 32-bit integer via {@link toInt} and updates {@link column}.
     */
    public get x(): number {
        return this.column;
    }

    public set x(value: number) {
        this.column = toInt(value);
    }

    /** Creates a {@link ManiaHitWindows} instance for judging hits on this object. */
    protected override createHitWindows(): HitWindows {
        return new ManiaHitWindows();
    }
}