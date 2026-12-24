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

/** Mod or component that scales playback clock rate at a given point in a beatmap. */
export interface IApplicableToRate {
    /**
     * Computes the adjusted playback rate at a given timestamp.
     *
     * @param time - Beatmap time in milliseconds at which the rate is evaluated.
     * @param rate - Incoming playback rate multiplier prior to this modifier.
     * @returns Resulting playback rate multiplier.
     */
    applyToRate(time: number, rate: number): number;
}

/** Checks whether `obj` implements {@link IApplicableToRate}. */
export function isApplicableToRate(obj: unknown): obj is IApplicableToRate {
    return typeof obj === "object" && obj !== null
        && "applyToRate" in obj;
}