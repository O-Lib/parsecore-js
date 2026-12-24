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

import type {IApplicableToBeatmapProcessor} from "../../Interfaces/IApplicableToBeatmapProcessor";
import type {IBeatmapProcessor} from "../../Interfaces/IBeatmapProcessor";
import type {BeatmapDifficulty} from "../../Parse/Sections/BeatmapDifficulty";
import {ModHardRock} from "../../Ruleset/Mods/ModHardRock";
import {toF32} from "../../Utils/ConvertNumber";
import type {CatchBeatmapProcessor} from "../Beatmaps";

/** osu!catch Hard Rock (`HR`) mod, scaling up difficulty attributes, enabling horizontal fruit offsets and randomization, and awarding a `1.12x` score multiplier. */
export class CatchModHardRock extends ModHardRock implements IApplicableToBeatmapProcessor {
    public override get scoreMultiplier(): number {
        return 1.12;
    }

    /**
     * Enables {@link CatchBeatmapProcessor.hardRockOffsets} so fruits receive osu!catch's Hard Rock
     * horizontal randomization and displacement during beatmap post-processing.
     *
     * @param beatmapProcessor - Beatmap processor instance (expected to be a {@link CatchBeatmapProcessor}).
     */
    public applyToBeatmapProcessor(beatmapProcessor: IBeatmapProcessor) {
        const processor = beatmapProcessor as CatchBeatmapProcessor;
        processor.hardRockOffsets = true;
    }

    /**
     * Applies base drain rate scaling and increases `overallDifficulty` and `approachRate` by `1.4x`
     * and `circleSize` by `1.3x` (as a `float32`), capping each attribute at `10`.
     */
    public override applyToDifficulty(difficulty: BeatmapDifficulty) {
        super.applyToDifficulty(difficulty);

        difficulty.overallDifficulty = Math.min(difficulty.overallDifficulty * CatchModHardRock.adjust_ratio, 10);
        difficulty.circleSize = Math.min(difficulty.circleSize * toF32(1.3), 10);
        difficulty.approachRate = Math.min(difficulty.approachRate * CatchModHardRock.adjust_ratio, 10);
    }
}