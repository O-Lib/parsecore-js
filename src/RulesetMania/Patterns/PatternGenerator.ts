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

import type {Beatmap} from "../../Parse/Beatmap";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import type {Pattern} from "./Pattern";

/** Base generator that converts a single source {@link HitObject} into one or more osu!mania {@link Pattern} instances. */
export abstract class PatternGenerator {
    /**
     * Initializes a pattern generator with source object, beatmap, column layout, and previous pattern context.
     *
     * @param hitObject - Source hit object being converted.
     * @param beatmap - Beatmap providing timing, effect, and difficulty metadata.
     * @param totalColumns - Total number of columns in the target mania beatmap.
     * @param previousPattern - Most recently generated pattern used to avoid unwanted stacking or guide stair progression.
     */
    protected constructor(
        protected readonly hitObject: HitObject,
        protected readonly beatmap: Beatmap,
        protected readonly totalColumns: number,
        protected readonly previousPattern: Pattern
    ) {
    }

    /** Generates one or more {@link Pattern} instances representing the converted {@link hitObject}. */
    public abstract generate(): Pattern[]
}