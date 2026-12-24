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

import {tryParseInt} from "../Utils/ConvertNumber";
import {SampleControlPoint} from "./Sections/ControlPoints/SampleControlPoint";

/** Describes a single hit sound sample played when a hit object is struck. */
export class HitSampleInfo {
    /** Standard normal hit sound sample name. */
    public static readonly hit_normal = "hitnormal";
    /** Whistle addition hit sound sample name. */
    public static readonly hit_whistle = "hitwhistle";
    /** Finish addition hit sound sample name. */
    public static readonly hit_finish = "hitfinish";
    /** Clap addition hit sound sample name. */
    public static readonly hit_clap = "hitclap";

    /** Normal sample bank identifier. */
    public static readonly bank_normal = "normal";
    /** Soft sample bank identifier. */
    public static readonly bank_soft = "soft";
    /** Drum sample bank identifier. */
    public static readonly bank_drum = "drum";

    /**
     * Creates a hit sample descriptor.
     *
     * @param name - Base sample name (such as {@link hit_normal} or {@link hit_clap}).
     * @param bank - Sample bank name ({@link bank_normal}, {@link bank_soft}, or {@link bank_drum}).
     * @param suffix - Optional suffix appended to the sample name for custom sample sets.
     * @param volume - Playback volume percentage (0–100).
     * @param editorAutoBank - Whether addition samples automatically inherit the normal sample's bank in the editor.
     * @param useBeatmapSamples - Whether beatmap-bundled custom samples should be preferred over skin/default samples.
     */
    constructor(
        public readonly name: string,
        public readonly bank = HitSampleInfo.bank_normal,
        public readonly suffix?: string,
        public volume = 100,
        public editorAutoBank = true,
        public useBeatmapSamples = false,
    ) {
    }

    /**
     * Ordered fallback resource lookup paths for resolving this sample
     * (`Gameplay/<bank>-<name><suffix>`, `Gameplay/<bank>-<name>`, then `Gameplay/<name>`).
     */
    public get lookupNames(): string[] {
        const names: string[] = [];

        if (this.suffix)
            names.push(`Gameplay/${this.bank}-${this.name}${this.suffix}`);

        names.push(`Gameplay/${this.bank}-${this.name}`);
        names.push(`Gameplay/${this.name}`);

        return names;
    }

    /**
     * Returns a copy of this sample with any specified fields overridden.
     *
     * @param newName - Replacement sample name, or `undefined` to keep the current value.
     * @param newBank - Replacement sample bank, or `undefined` to keep the current value.
     * @param newSuffix - Replacement sample suffix, or `undefined` to keep the current value.
     * @param newVolume - Replacement playback volume percentage, or `undefined` to keep the current value.
     * @param newEditorAutoBank - Replacement auto-bank flag, or `undefined` to keep the current value.
     * @param newUseBeatmapSamples - Replacement beatmap-samples flag, or `undefined` to keep the current value.
     */
    public createWith(
        newName?: string,
        newBank?: string,
        newSuffix?: string,
        newVolume?: number,
        newEditorAutoBank?: boolean,
        newUseBeatmapSamples?: boolean,
    ): HitSampleInfo {
        return new HitSampleInfo(
            newName ?? this.name,
            newBank ?? this.bank,
            newSuffix ?? this.suffix,
            newVolume ?? this.volume,
            newEditorAutoBank ?? this.editorAutoBank,
            newUseBeatmapSamples ?? this.useBeatmapSamples,
        );
    }
}

/**
 * Hit sample descriptor carrying osu! stable legacy metadata, including numeric
 * custom sample bank indexing and layered normal-sample playback.
 */
export class LegacyHitSampleInfo extends HitSampleInfo {
    /** Whether a non-empty sample bank was explicitly provided on construction. */
    public bankSpecified: boolean;

    /**
     * Creates a legacy hit sample descriptor, deriving {@link suffix} and {@link useBeatmapSamples}
     * from `customSampleBank`.
     *
     * @param name - Base sample name.
     * @param bank - Explicit sample bank name, or `undefined` to fall back to {@link SampleControlPoint.default_bank}.
     * @param volume - Playback volume percentage, or `0` to inherit from the active sample control point.
     * @param editorAutoBank - Whether addition banks are automatically matched by the editor.
     * @param customSampleBank - Legacy custom sample set index (`0` = default, `1` = beatmap custom without suffix, `>= 2` = numbered suffix).
     * @param isLayered - Whether this normal sample is layered behind addition samples rather than explicitly enabled.
     */
    constructor(
        name: string,
        bank?: string,
        volume = 0,
        editorAutoBank = false,
        customSampleBank = 0,
        public isLayered = false,
    ) {
        super(
            name,
            bank ?? SampleControlPoint.default_bank,
            customSampleBank >= 2 ? customSampleBank.toString() : undefined,
            volume,
            editorAutoBank,
            customSampleBank >= 1,
        );

        this.bankSpecified = bank !== undefined && bank !== "";
    }

    /** Legacy numeric custom sample bank index reconstructed from {@link suffix} and {@link useBeatmapSamples}. */
    public get customSampleBank(): number {
        if (this.suffix)
            return Number(this.suffix);

        return this.useBeatmapSamples ? 1 : 0;
    }

    /**
     * Returns a new {@link LegacyHitSampleInfo} with overridden fields, translating `newSuffix`
     * and `newUseBeatmapSamples` back into a numeric {@link customSampleBank} index.
     *
     * @param newName - Replacement sample name, or `undefined` to keep the current value.
     * @param newBank - Replacement sample bank, or `undefined` to keep the current value.
     * @param newSuffix - Replacement suffix parsed as a custom sample bank index, or `undefined` to keep the current value.
     * @param newVolume - Replacement playback volume percentage, or `undefined` to keep the current value.
     * @param newEditorAutoBank - Replacement auto-bank flag, or `undefined` to keep the current value.
     * @param newUseBeatmapSamples - Replacement beatmap-samples flag, or `undefined` to keep the current value.
     */
    public override createWith(
        newName?: string,
        newBank?: string,
        newSuffix?: string,
        newVolume?: number,
        newEditorAutoBank?: boolean,
        newUseBeatmapSamples?: boolean
    ): HitSampleInfo {
        const suffix = newSuffix ?? this.suffix;
        const useBeatmapSamples = newUseBeatmapSamples ?? this.useBeatmapSamples;

        let newCustomSampleBank = 0;
        if (suffix !== undefined)
            newCustomSampleBank = tryParseInt(suffix) ?? 0;

        if (newCustomSampleBank === 0 && useBeatmapSamples)
            newCustomSampleBank = 1;

        return this.legacyCreateWith(newName, newBank, newVolume, newEditorAutoBank, newCustomSampleBank);
    }

    /**
     * Returns a copy of this legacy sample with any specified legacy fields overridden.
     *
     * @param newName - Replacement sample name, or `undefined` to keep the current value.
     * @param newBank - Replacement sample bank, or `undefined` to keep the current value.
     * @param newVolume - Replacement playback volume percentage, or `undefined` to keep the current value.
     * @param newEditorAutoBank - Replacement auto-bank flag, or `undefined` to keep the current value.
     * @param newCustomSampleBank - Replacement custom sample bank index, or `undefined` to keep the current value.
     * @param newIsLayered - Replacement layered flag, or `undefined` to keep the current value.
     */
    public legacyCreateWith(
        newName?: string,
        newBank?: string,
        newVolume?: number,
        newEditorAutoBank?: boolean,
        newCustomSampleBank?: number,
        newIsLayered?: boolean
    ): LegacyHitSampleInfo {
        return new LegacyHitSampleInfo(
            newName ?? this.name,
            newBank ?? this.bank,
            newVolume ?? this.volume,
            newEditorAutoBank ?? this.editorAutoBank,
            newCustomSampleBank ?? this.customSampleBank,
            newIsLayered ?? this.isLayered
        );
    }
}

/** Legacy hit sample backed by a custom audio filename specified on a hit object. */
export class FileHitSampleInfo extends LegacyHitSampleInfo {
    /**
     * Creates a file-backed hit sample with a normal fallback bank and custom sample index `1`.
     *
     * @param filename - Beatmap-relative filename of the custom hit sound audio file.
     * @param volume - Playback volume percentage (0–100).
     */
    constructor(
        public readonly filename: string,
        volume: number,
    ) {
        super(
            HitSampleInfo.hit_normal,
            HitSampleInfo.bank_normal,
            volume,
            undefined,
            1,
        );
    }

    /**
     * Resource lookup paths starting with {@link filename} and its extensionless stem,
     * followed by the standard {@link HitSampleInfo.lookupNames} fallbacks.
     */
    public override get lookupNames(): string[] {
        const stem = this.filename.replace(/\.[^/.]+$/, "");

        return [this.filename, stem].concat(super.lookupNames);
    }

    /** Returns a new {@link FileHitSampleInfo} preserving {@link filename} and applying only `newVolume` when given. */
    public override legacyCreateWith(
        _newName?: string,
        _newBank?: string,
        newVolume?: number,
        _newEditorAutoBank?: boolean,
        _newCustomSampleBank?: number,
        _newIsLayered?: boolean
    ): LegacyHitSampleInfo {
        return new FileHitSampleInfo(this.filename, newVolume ?? this.volume);
    }
}

/** Hit sample descriptor used for osu!catch bananas with fixed metronome and banana lookup paths. */
export class BananaHitSampleInfo extends HitSampleInfo {
    private readonly lookup_names = ["Gameplay/metronomelow", "Gameplay/catch-banana"];

    /**
     * Creates a banana hit sample, optionally copying properties from an existing {@link HitSampleInfo}.
     *
     * @param info - Source sample whose fields should be copied.
     */
    constructor(
        info?: HitSampleInfo
    ) {
        super(
            info?.name ?? "",
            info?.bank ?? HitSampleInfo.bank_normal,
            info?.suffix,
            info?.volume ?? 100,
            info?.editorAutoBank ?? true,
            info?.useBeatmapSamples ?? false
        );
    }

    /** Fixed lookup paths (`Gameplay/metronomelow` and `Gameplay/catch-banana`) used for banana catches. */
    public override get lookupNames(): string[] {
        return this.lookup_names;
    }

    /** Returns a new {@link BananaHitSampleInfo} with any specified fields overridden. */
    public override createWith(
        newName?: string,
        newBank?: string,
        newSuffix?: string,
        newVolume?: number,
        newEditorAutoBank?: boolean,
        newUseBeatmapSamples?: boolean
    ): HitSampleInfo {
        const info = new HitSampleInfo(
            newName ?? this.name,
            newBank ?? this.bank,
            newSuffix ?? this.suffix,
            newVolume ?? this.volume,
            newEditorAutoBank ?? this.editorAutoBank,
            newUseBeatmapSamples ?? this.useBeatmapSamples
        );

        return new BananaHitSampleInfo(info);
    }
}
