// MIT License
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
//

import {
    calculatePerformance,
    type DifficultyAttributes,
    type ModePerformanceMap,
    type ModeScoreMap
} from "../pipeline/dispatch";

/**
 * Performance points (PP) calculator bound to precomputed {@link DifficultyAttributes}.
 *
 * Reusing a single `Performance` instance avoids recalculating difficulty when evaluating
 * multiple accuracy or hit-statistic scenarios on the same beatmap and mod combination.
 *
 * @example
 * ```ts
 * const diff = new Difficulty({mods: "DT"}).calculate(beatmap);
 * const perf = new Performance(diff).calculate({accuracy: 0.985, misses: 1});
 * ```
 */
export class Performance<D extends DifficultyAttributes = DifficultyAttributes> {
    /** Precomputed difficulty attributes used as input for PP evaluation. */
    public readonly difficulty: D;

    /**
     * Creates a performance calculator for the given difficulty attributes.
     *
     * @param difficulty - Difficulty attributes returned by {@link Difficulty.calculate}.
     */
    constructor(difficulty: D) {
        this.difficulty = difficulty;
    }

    /**
     * Calculates PP for the supplied score parameters, defaulting to a 100% full-combo play if omitted.
     *
     * @param score - Optional mode-specific score statistics (accuracy, hit counts, combo, misses, etc.).
     * @returns Mode-specific performance attributes including total PP and individual skill components.
     */
    public calculate(score?: ModeScoreMap[D["mode"]]): ModePerformanceMap[D["mode"]] {
        return calculatePerformance(this.difficulty, score) as ModePerformanceMap[D["mode"]];
    }
}
