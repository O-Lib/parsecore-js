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
import {Mod, type ModConstructor} from "../../Ruleset/Mods/Mod";
import type {ManiaBeatmapConverter} from "../Beatmaps";

/** Base class for osu!mania key-count conversion mods (`1K`–`10K`) that override the target column count on converted beatmaps. */
export abstract class ManiaModKey extends Mod implements IApplicableToBeatmapConverter {
    /** Target number of columns per stage enforced by this key mod. */
    public abstract keyCount: number;

    public override get type(): ModType {
        return ModType.Conversion;
    }

    /** Returns every other key-count mod class (`1K`–`10K`) as incompatible with this mod. */
    public override get incompatibleMods(): ModConstructor[] {
        const keyMods: ModConstructor[] = [
            ManiaModKey1,
            ManiaModKey2,
            ManiaModKey3,
            ManiaModKey4,
            ManiaModKey5,
            ManiaModKey6,
            ManiaModKey7,
            ManiaModKey8,
            ManiaModKey9,
            ManiaModKey10
        ];

        return keyMods.filter(mod => mod !== this.constructor);
    }

    /** Key mods default to ranked (`4K`–`9K`), while `1K`–`3K` and `10K` override this to `false`. */
    public override get ranked(): boolean {
        return true;
    }

    /** Default `0.9x` score multiplier applied by osu!mania key-count conversion mods. */
    public override get scoreMultiplier(): number {
        return 0.9;
    }

    /**
     * Sets {@link ManiaBeatmapConverter.targetColumns} to {@link keyCount} when converting a non-mania beatmap;
     * leaves native osu!mania beatmaps unchanged.
     *
     * @param beatmapConverter - Converter instance to update.
     */
    public applyToBeatmapConverter(beatmapConverter: IBeatmapConverter) {
        const converter = beatmapConverter as ManiaBeatmapConverter;

        if (converter.isForCurrentRuleset)
            return;

        converter.targetColumns = this.keyCount;
    }
}

/** Unranked osu!mania One Key (`1K`) conversion mod restricting converted beatmaps to a single column. */
export class ManiaModKey1 extends ManiaModKey {
    public override name = "One Key";
    public override acronym = "1K";
    public override description = "Play with one key.";
    public override keyCount = 1;

    public override get ranked(): boolean {
        return false;
    }
}

/** Unranked osu!mania Two Keys (`2K`) conversion mod converting non-mania beatmaps to 2 columns. */
export class ManiaModKey2 extends ManiaModKey {
    public override name = "Two Keys";
    public override acronym = "2K";
    public override description = "Play with two keys.";
    public override keyCount = 2;

    public override get ranked(): boolean {
        return false;
    }
}

/** Unranked osu!mania Three Keys (`3K`) conversion mod converting non-mania beatmaps to 3 columns. */
export class ManiaModKey3 extends ManiaModKey {
    public override name = "Three Keys";
    public override acronym = "3K";
    public override description = "Play with three keys.";
    public override keyCount = 3;

    public override get ranked(): boolean {
        return false;
    }
}

/** osu!mania Four Keys (`4K`) conversion mod converting non-mania beatmaps to 4 columns. */
export class ManiaModKey4 extends ManiaModKey {
    public override name = "Four Keys";
    public override acronym = "4K";
    public override description = "Play with four keys.";
    public override keyCount = 4;
}

/** osu!mania Five Keys (`5K`) conversion mod converting non-mania beatmaps to 5 columns. */
export class ManiaModKey5 extends ManiaModKey {
    public override name = "Five Keys";
    public override acronym = "5K";
    public override description = "Play with five keys.";
    public override keyCount = 5;
}

/** osu!mania Six Keys (`6K`) conversion mod converting non-mania beatmaps to 6 columns. */
export class ManiaModKey6 extends ManiaModKey {
    public override name = "Six Keys";
    public override acronym = "6K";
    public override description = "Play with six keys.";
    public override keyCount = 6;
}

/** osu!mania Seven Keys (`7K`) conversion mod converting non-mania beatmaps to 7 columns. */
export class ManiaModKey7 extends ManiaModKey {
    public override name = "Seven Keys";
    public override acronym = "7K";
    public override description = "Play with seven keys.";
    public override keyCount = 7;
}

/** osu!mania Eight Keys (`8K`) conversion mod converting non-mania beatmaps to 8 columns. */
export class ManiaModKey8 extends ManiaModKey {
    public override name = "Eight Keys";
    public override acronym = "8K";
    public override description = "Play with eight keys.";
    public override keyCount = 8;
}

/** osu!mania Nine Keys (`9K`) conversion mod converting non-mania beatmaps to 9 columns. */
export class ManiaModKey9 extends ManiaModKey {
    public override name = "Nine Keys";
    public override acronym = "9K";
    public override description = "Play with nine keys.";
    public override keyCount = 9;
}

/** Unranked osu!mania Ten Keys (`10K`) conversion mod converting non-mania beatmaps to 10 columns. */
export class ManiaModKey10 extends ManiaModKey {
    public override name = "Ten Keys";
    public override acronym = "10K";
    public override description = "Play with ten keys.";
    public override keyCount = 10;

    public override get ranked(): boolean {
        return false;
    }
}