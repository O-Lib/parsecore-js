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

import type {ILegacyScoreSimulator} from "./ILegacyScoreSimulator";

/** Ruleset that maps to a legacy osu! mode ID and supports legacy score simulation. */
export interface ILegacyRuleset {
    /** Numeric ruleset identifier used in `.osu` files (`0` = osu!, `1` = taiko, `2` = catch, `3` = mania). */
    readonly legacyID: number;

    /** Creates a legacy score simulator for computing classic score attributes under this ruleset. */
    createLegacyScoreSimulator(): ILegacyScoreSimulator;
}

/** Checks whether `obj` implements {@link ILegacyRuleset}. */
export function isHasLegacyRuleset(obj: unknown): obj is ILegacyRuleset {
    return typeof obj === "object" && obj !== null
        && "legacyID" in obj
        && "createLegacyScoreSimulator" in obj
        && typeof obj.createLegacyScoreSimulator === "function";
}
