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

import type {IApplicableToBeatmap} from "../../Interfaces/IApplicableToBeatmap";
import type {Beatmap} from "../../Parse/Beatmap";
import type {HitObject} from "../Objects/HitObject";
import {Mod} from "./Mod";

/** Base class for mods that adjust hit object visibility and track the first adjustable object in a beatmap. */
export abstract class ModWithVisibilityAdjustment extends Mod implements IApplicableToBeatmap {
    /** First hit object in the beatmap that qualifies for visibility adjustment, set by {@link applyToBeatmap}. */
    protected firstObject?: HitObject

    /** Locates and stores the first visibility-adjustable hit object in `beatmap` as {@link firstObject}. */
    public applyToBeatmap(beatmap: Beatmap) {
        this.firstObject = this.getFirstAdjustableObjectRecursive(beatmap.hitObjects)
    }

    /**
     * Determines whether a hit object can serve as {@link firstObject} for visibility adjustments.
     * Returns `true` for all objects by default; subclasses override this to skip non-adjustable objects such as spinners.
     *
     * @param _hitObject - Candidate hit object to inspect.
     */
    protected isFirstAdjustableObject(_hitObject: HitObject): boolean {
        return true
    }

    /** Performs a depth-first search across `hitObjects` and their nested hit objects for the first match to {@link isFirstAdjustableObject}. */
    private getFirstAdjustableObjectRecursive(hitObjects: HitObject[]): HitObject | undefined {
        for (const h of hitObjects) {
            if (this.isFirstAdjustableObject(h))
                return h

            const nested = this.getFirstAdjustableObjectRecursive(h.nestedHitObjects)
            if (nested !== undefined)
                return nested
        }

        return undefined
    }
}