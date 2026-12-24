/**
 * MIT License
 *
 * Copyright (c) 2026 O!Lib
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */


import {SampleControlPoint} from "../Beatmaps/ControlPoints/SampleControlPoint";

/**
 * Describes a gameplay hit sample.
 */
export class HitSampleInfo {
    static HIT_NORMAL = "hitnormal";
    static HIT_WHISTLE = "hitwhistle";
    static HIT_FINISH = "hitfinish";
    static HIT_CLAP = "hitclap";

    static BANK_NORMAL = "normal";
    static BANK_SOFT = "soft";
    static BANK_DRUM = "drum";

    static HIT_FLOURISH = "hitflourish";
    static BANK_STRONG = "strong";

    static ALL_ADDITIONS = Object.freeze([
        HitSampleInfo.HIT_WHISTLE,
        HitSampleInfo.HIT_FINISH,
        HitSampleInfo.HIT_CLAP
    ]);
    static ALL_BANKS = Object.freeze([
        HitSampleInfo.BANK_NORMAL,
        HitSampleInfo.BANK_SOFT,
        HitSampleInfo.BANK_DRUM
    ]);

    /**
     *
     * @param name {string}
     * @param bank {string}
     * @param suffix {string|null}
     * @param volume {number}
     * @param editorAutoBank {boolean}
     * @param useBeatmapSamples {boolean}
     */
    constructor(
        name,
        bank = SampleControlPoint.DEFAULT_BANK,
        suffix = null,
        volume = 100,
        editorAutoBank = true,
        useBeatmapSamples = false
    ) {
        this.Name = name;
        this.Bank = bank;
        this.Suffix = suffix;
        this.Volume = volume;
        this.EditorAutoBank = editorAutoBank;
        this.UseBeatmapSamples = useBeatmapSamples;
    }

    /**
     * @return {Generator<string>}
     */
    * lookupNames() {
        if (this.Suffix) {
            yield `Gameplay/${this.Bank}-${this.Name}${this.Suffix}`;
        }
        yield `Gameplay/${this.Bank}${this.Name}`;
        yield `Gameplay/${this.Name}`;
    }

    /**
     * Retrieve all possible filenames that can be used as a source, returned in order of preference (highest first).
     * @return {string[]}
     * @constructor
     */
    get LookupNames() {
        return Array.from(this.lookupNames());
    }

    /**
     * Creates a new ``HitSampleInfo`` with overridden values.
     * @param newName {string|null}
     * @param newBank {string|null}
     * @param newSuffix {string|null}
     * @param newVolume {number|null}
     * @param newEditorAutoBank {boolean|null}
     * @param newUseBeatmapSamples {boolean|null}
     * @return {HitSampleInfo}
     * @constructor
     */
    With(
        newName = null,
        newBank = null,
        newSuffix = null,
        newVolume = null,
        newEditorAutoBank = null,
        newUseBeatmapSamples = null
    ) {
        return new HitSampleInfo(
            newName ?? this.Name,
            newBank ?? this.Bank,
            newSuffix ?? this.Suffix,
            newVolume ?? this.Volume,
            newEditorAutoBank ?? this.EditorAutoBank,
            newUseBeatmapSamples ?? this.UseBeatmapSamples
        );
    }
}