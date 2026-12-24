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

import {
    type HasComboInformation,
    isHasComboInformation,
} from "../Interfaces/HitObjects/HasComboInformation";
import type {IBeatmapProcessor} from "../Interfaces/IBeatmapProcessor";
import type {Beatmap} from "../Parse/Beatmap";

/** Applies ruleset-specific pre-processing and post-processing passes to a converted beatmap. */
export class BeatmapProcessor implements IBeatmapProcessor {
    /**
     * Initializes a processor for a converted beatmap.
     *
     * @param beatmap - Converted beatmap to process in place.
     */
    constructor(
        public readonly beatmap: Beatmap
    ) {
    }

    /** Runs before hit object defaults are applied, updating combo indices across objects implementing {@link HasComboInformation}. */
    public preProcess() {
        let lastObject: HasComboInformation | undefined;

        for (const hitObject of this.beatmap.hitObjects.filter(h => isHasComboInformation(h))) {
            hitObject.updateComboInformation(lastObject);
            lastObject = hitObject;
        }
    }

    /**
     * Runs after hit object defaults and hit-object mods have been applied.
     * Override in subclasses for final adjustments such as object stacking.
     */
    public postProcess() {
    }
}