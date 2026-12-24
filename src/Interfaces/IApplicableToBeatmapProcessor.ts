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

import type {IBeatmapProcessor} from "./IBeatmapProcessor";

/** Mod or component that configures a beatmap processor before pre- and post-processing. */
export interface IApplicableToBeatmapProcessor {
    /** Configures the given {@link IBeatmapProcessor} prior to processing a beatmap. */
    applyToBeatmapProcessor(beatmapProcessor: IBeatmapProcessor): void;
}

/** Checks whether `obj` implements {@link IApplicableToBeatmapProcessor}. */
export function isApplicableToBeatmapProcessor(obj: unknown): obj is IApplicableToBeatmapProcessor {
    return typeof obj === "object" && obj !== null
        && "applyToBeatmapProcessor" in obj;
}