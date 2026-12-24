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

/** Bitmask flags encoding hit object types and combo metadata in legacy `.osu` files. */
export enum LegacyHitObjectType {
    /** Standard hit circle. */
    Circle = 1,
    /** Slider with a path and optional repeats. */
    Slider = 1 << 1,
    /** Marks the start of a new combo sequence. */
    NewCombo = 1 << 2,
    /** Spinner lasting for a defined duration. */
    Spinner = 1 << 3,
    /** Three-bit mask storing the number of combo colors to skip on a new combo. */
    ComboOffset = (1 << 4) | (1 << 5) | (1 << 6),
    /** osu!mania long hold note. */
    Hold = 1 << 7,
    /** Combined mask covering all base hit object type bits (`Circle | Slider | Spinner | Hold`). */
    ObjectTypes = Circle | Slider | Spinner | Hold
}