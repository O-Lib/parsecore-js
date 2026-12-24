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

import type {IApplicableToRate} from "../../Interfaces/IApplicableToRate";
import {Mod, type ModConstructor} from "./Mod";

/** Base class for mods that alter beatmap playback speed. */
export abstract class ModRateAdjust extends Mod implements IApplicableToRate {
    /** Multiplier applied to the beatmap's playback rate (for example, `1.5` for 1.5x speed). */
    public abstract readonly speedChange: number;

    /** Marks all {@link ModRateAdjust} subclasses mutually incompatible so playback speed mods cannot stack. */
    public override get incompatibleMods(): ModConstructor[] {
        return [ModRateAdjust];
    }

    /** Copies {@link speedChange} from another instance of the same mod class. */
    public override copyFrom(source: Mod) {
        super.copyFrom(source);
        (this as {speedChange: number}).speedChange = (source as ModRateAdjust).speedChange
    }

    /** Checks whether `other` has the same concrete mod class and an identical {@link speedChange} value. */
    public override equals(other: Mod): boolean {
        return super.equals(other) && this.speedChange === (other as ModRateAdjust).speedChange;
    }

    /**
     * Scales an existing playback rate by {@link speedChange}.
     *
     * @param _time - Timestamp in milliseconds (unused by constant-rate mods).
     * @param rate - Incoming playback rate multiplier to scale; defaults to `1`.
     */
    public applyToRate(_time: number, rate: number = 1): number {
        return rate * this.speedChange;
    }
}