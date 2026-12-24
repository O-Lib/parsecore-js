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

import {inspect} from "node:util";

/** Represents a beatmap musical time signature with a quarter-note denominator (`numerator/4`). */
export class TimeSignature {
    /**
     * Creates a time signature with the given number of beats per measure.
     *
     * @param numerator - Number of beats per bar; must be greater than `0`.
     * @throws `RangeError` if `numerator` is less than or equal to `0`.
     */
    constructor(public readonly numerator: number) {
        if (numerator <= 0)
            throw new RangeError("The numerator cannot be less or equal 0.");
    }

    /** Standard 3/4 (triple) time signature. */
    public static readonly triple = new TimeSignature(3);
    /** Standard 4/4 (quadruple) time signature. */
    public static readonly quadruple = new TimeSignature(4);

    [inspect.custom](): string {
        return `${this.numerator}/4`;
    }
}
