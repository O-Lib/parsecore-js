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

/**
 * Bitmask flags guiding column placement and note density when converting
 * legacy beatmaps into osu!mania patterns.
 */
export enum PatternType {
    /** No special placement constraints. */
    None,
    /** Places notes in the same column(s) as the previous pattern. */
    ForceStack,
    /** Prevents notes from reusing columns occupied by the previous pattern. */
    ForceNotStack = 1 << 1,
    /** Restricts the generated pattern to a single note. */
    KeepSingle = 1 << 2,
    /** Uses lower chord-generation probabilities when choosing note counts. */
    LowProbability = 1 << 3,
    /** Alternates note placement across columns. */
    Alternate = 1 << 4,
    /** Forces conversion to produce a slider-style hold pattern. */
    ForceSigSlider = 1 << 5,
    /** Prevents conversion from producing a slider-style hold pattern. */
    ForceNotSlider = 1 << 6,
    /** Places chord notes in adjacent sequential columns rather than randomly scattered ones. */
    Gathered = 1 << 7,
    /** Generates notes symmetrically mirrored across the playfield center. */
    Mirror = 1 << 8,
    /** Mirrors the previous pattern's columns across the playfield. */
    Reverse = 1 << 9,
    /** Cycles a single note to the opposite side of the playfield relative to the previous column. */
    Cycle = 1 << 10,
    /** Advances each successive note one column to the right, wrapping around. */
    Stair = 1 << 11,
    /** Advances each successive note one column to the left, wrapping around. */
    ReverseStair = 1 << 12
}