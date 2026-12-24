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

import {ModType} from "../../Enums/ModType";
import type {IApplicableToBeatmapConverter} from "../../Interfaces/IApplicableToBeatmapConverter";
import type {IBeatmapConverter} from "../../Interfaces/IBeatmapConverter";
import {Mod} from "../../Ruleset/Mods/Mod";
import type {ManiaBeatmapConverter} from "../Beatmaps";

/** osu!mania Dual Stages (`DS`) conversion mod that splits converted non-mania beatmaps across two identical playfield stages. */
export class ManiaModDualStages extends Mod implements IApplicableToBeatmapConverter {
    public override name = "Dual Stages";
    public override acronym = "DS";
    public override description = "Double the stages, double the fun!";

    public override get type(): ModType {
        return ModType.Conversion;
    }

    /**
     * Enables {@link ManiaBeatmapConverter.dual} when converting a non-mania beatmap;
     * leaves native osu!mania beatmaps unchanged.
     *
     * @param beatmapConverter - Converter instance to update.
     */
    public applyToBeatmapConverter(beatmapConverter: IBeatmapConverter) {
        const converter = beatmapConverter as ManiaBeatmapConverter;

        if (converter.isForCurrentRuleset)
            return;

        converter.dual = true;
    }
}