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

import type {Color4} from "../Parse/Decoder";

/** Object that stores combo color palettes parsed from or written to a `[Colours]` section. */
export interface HasComboColours {
    /** Resolved combo colors used when encoding or rendering, if available. */
    readonly comboColours?: Color4[];
    /** Custom `ComboN` colors populated during beatmap decoding. */
    readonly customComboColours: Color4[];
}

/** Checks whether `obj` implements {@link HasComboColours}. */
export function isHasComboColours(obj: unknown): obj is HasComboColours {
    return typeof obj === "object" && obj !== null
        && "customComboColours" in obj;
}