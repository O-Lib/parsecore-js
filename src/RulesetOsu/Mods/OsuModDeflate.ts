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
import type {Mod, ModConstructor} from "../../Ruleset/Mods/Mod";
import {ModWithVisibilityAdjustment} from "../../Ruleset/Mods/ModWithVisibilityAdjustment";
import {toF32} from "../../Utils/ConvertNumber";
import {clamp, roundHalfEven} from "../../Utils/MathUtils";
import {OsuModTraceable} from "./OsuModTraceable";

/** osu!standard Deflate (`DF`) mod, causing hit objects to start enlarged and shrink toward their normal size as they approach. */
export class OsuModDeflate extends ModWithVisibilityAdjustment {
    private static min_scale = 1;
    private static max_scale = 25;

    private _startScale: number = 2;

    public override name = "Deflate";
    public override acronym = "DF";
    public override description = "Hit them at the right size!";

    public override get type(): ModType {
        return ModType.Fun;
    }

    public override get incompatibleMods(): ModConstructor[] {
        return [OsuModDeflate, OsuModTraceable];
    }

    /**
     * Initial size multiplier applied to hit objects before they shrink, defaulting to `2`.
     * Assigned values are narrowed to `float32`, clamped to `[1, 25]`, and rounded to one decimal place using round-half-to-even.
     */
    public get startScale(): number {
        return this._startScale;
    }

    public set startScale(value: number) {
        const clamped = clamp(toF32(value), OsuModDeflate.min_scale, OsuModDeflate.max_scale);
        this._startScale = toF32(roundHalfEven(Number(`${Number(clamped.toPrecision(7))}e1`)) / 10);
    }

    /** Score multiplier that starts at `1` for {@link startScale} up to `2` and decreases by `0.02` per unit above `2`. */
    public override get scoreMultiplier(): number {
        return 1 - Math.max(0, 0.02 * (this.startScale - 2));
    }

    /** Copies {@link startScale} from another {@link OsuModDeflate} instance. */
    public override copyFrom(source: Mod) {
        super.copyFrom(source);
        const df = source as OsuModDeflate;
        this._startScale = df._startScale;
    }

    /** Checks whether `other` is an {@link OsuModDeflate} instance with the same {@link startScale}. */
    public override equals(other: Mod): boolean {
        return super.equals(other) && this.startScale === (other as OsuModDeflate).startScale;
    }
}