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

import {toInt} from "../../Utils/ConvertNumber";
import type {Vector2} from "../../Utils/Vector2";
import {type HasPath, isHasPath} from "./HasPath";
import {type HasRepeats, isHasRepeats, spanCount} from "./HasRepeats";

/** Hit object combining a slider path ({@link HasPath}) with zero or more back-and-forth repeats ({@link HasRepeats}). */
export interface HasPathWithRepeats extends HasPath, HasRepeats {
}

/**
 * Computes the position along `obj`'s path at overall completion `progress`,
 * accounting for direction reversals on odd-numbered repeat spans.
 *
 * @param obj - Path-bearing hit object with repeats.
 * @param progress - Normalized progress across all spans in `[0, 1]`.
 */
export function curvePositionAt(obj: HasPathWithRepeats, progress: number): Vector2 {
    return obj.path.positionAt(progressAt(obj, progress));
}

/**
 * Converts overall completion `progress` across all spans into a single-span
 * path progress value in `[0, 1]`, reversing direction on odd spans.
 *
 * @param obj - Path-bearing hit object with repeats.
 * @param progress - Normalized progress across all spans in `[0, 1]`.
 */
export function progressAt(obj: HasPathWithRepeats, progress: number): number {
    let p = progress * spanCount(obj) % 1

    if (spanAt(obj, progress) % 2 === 1)
        p = 1 - p

    return p
}

/**
 * Returns the zero-based span index corresponding to overall completion `progress`,
 * truncated to a 32-bit integer via {@link toInt}.
 *
 * @param obj - Path-bearing hit object with repeats.
 * @param progress - Normalized progress across all spans in `[0, 1]`.
 */
export function spanAt(obj: HasPathWithRepeats, progress: number): number {
    return toInt(progress * spanCount(obj))
}

/** Checks whether `obj` implements {@link HasPathWithRepeats}. */
export function isHasPathWithRepeats(obj: unknown): obj is HasPathWithRepeats {
    return typeof obj === "object" && obj !== null
        && isHasPath(obj)
        && isHasRepeats(obj);
}