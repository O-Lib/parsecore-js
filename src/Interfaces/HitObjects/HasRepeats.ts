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

import type {HitSampleInfo} from "../../Parse/Audio";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import {type HasDuration, isHasDuration} from "./HasDuration";

/** Hit object that traverses its duration one or more times with per-node hit samples. */
export interface HasRepeats extends HasDuration {
    /** Number of times the object reverses after its initial span (`0` means a single span). */
    repeatCount: number;
    /** Hit samples played at each node (head, every repeat turnaround, and tail). */
    readonly nodeSamples: HitSampleInfo[][];
}

/** Total number of spans traversed by `obj` (`obj.repeatCount + 1`). */
export function spanCount(obj: HasRepeats): number {
    return obj.repeatCount + 1;
}

/**
 * Returns the hit samples for a specific node index, falling back to `obj.samples`
 * when `nodeIndex` exceeds {@link HasRepeats.nodeSamples}.
 *
 * @typeParam T - Hit object type implementing {@link HasRepeats}.
 * @param obj - Repeating hit object to query.
 * @param nodeIndex - Zero-based index of the node (head = `0`, repeats = `1..repeatCount`, tail = `repeatCount + 1`).
 */
export function getNodeSamples<T extends HitObject & HasRepeats>(obj: T, nodeIndex: number): HitSampleInfo[] {
    return nodeIndex < obj.nodeSamples.length
        ? obj.nodeSamples[nodeIndex]
        : obj.samples;
}

/**
 * Ensures `obj.nodeSamples` has an entry for every node (`repeatCount + 2` entries),
 * cloning `obj.samples` via `createWith()` to pad any missing nodes in place.
 *
 * @typeParam T - Hit object type implementing {@link HasRepeats}.
 * @param obj - Repeating hit object whose {@link HasRepeats.nodeSamples} array will be padded.
 */
export function populateNodeSamples<T extends HitObject & HasRepeats>(obj: T): void {
    if (obj.nodeSamples.length >= obj.repeatCount + 2)
        return;

    while (obj.nodeSamples.length < obj.repeatCount + 2) {
        obj.nodeSamples.push(obj.samples.map(o => o.createWith()));
    }
}

/** Checks whether `obj` implements {@link HasRepeats}. */
export function isHasRepeats(obj: unknown): obj is HasRepeats {
    return typeof obj === "object" && obj !== null
        && isHasDuration(obj)
        && "repeatCount" in obj
        && "nodeSamples" in obj;
}