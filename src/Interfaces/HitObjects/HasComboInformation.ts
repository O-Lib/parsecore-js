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

import {type HasCombo, isHasCombo} from "./HasCombo";

/** Hit object that tracks full combo indexing and color offset state across a beatmap. */
export interface HasComboInformation extends HasCombo {
    /** Zero-based index of this object within its current combo sequence. */
    indexInCurrentCombo: number;
    /** Sequential combo group index, incrementing by 1 on each new combo. */
    comboIndex: number;
    /** Combo group index including accumulated {@link comboOffset} color skips. */
    comboIndexWithOffsets: number;
    /** Whether this hit object starts a new combo. */
    newCombo: boolean;
    /** Number of combo colors to skip when starting a new combo. */
    comboOffset: number;
    /** Whether this hit object is the final object before the next combo begins. */
    lastInCombo: boolean;

    /**
     * Computes this object's combo counters from the preceding combo-tracked object
     * and marks `lastObject.lastInCombo` when a new combo starts.
     *
     * @param lastObject - Previous combo-bearing object in the beatmap, or `undefined` for the first object.
     */
    updateComboInformation(lastObject?: HasComboInformation): void;
}

/** Checks whether `obj` implements {@link HasComboInformation}. */
export function isHasComboInformation(obj: unknown): obj is HasComboInformation {
    return typeof obj === "object" && obj !== null
        && "indexInCurrentCombo" in obj
        && "comboIndex" in obj
        && "comboIndexWithOffsets" in obj
        && "lastInCombo" in obj
        && "updateComboInformation" in obj
        && isHasCombo(obj);
}