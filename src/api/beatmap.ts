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

import type {
    BeatmapData,
    BreakSpan,
    ColorPalette,
    DifficultyParams,
    EditorConfig,
    GameMode,
    MapMetadata,
    MapObject,
    ParseDetail,
    PlaybackConfig,
    TimingTable
} from "../core/types";
import {parseBeatmap} from "../format/decoder";
import {encodeBeatmap} from "../format/encoder";

const utf8Decoder = new TextDecoder("utf-8");

/** Accepted raw input sources for constructing a {@link Beatmap}: `.osu` text, UTF-8 bytes, or pre-parsed `BeatmapData`. */
export type BeatmapSource = string | Uint8Array | BeatmapData;

/** Beatmap representation accepted by calculation and serialization APIs. */
export type BeatmapInput = Beatmap | BeatmapData;

/**
 * High-level wrapper around parsed `.osu` beatmap data with convenient property accessors
 * and `.osu` re-serialization support.
 *
 * @example
 * ```ts
 * const beatmap = new Beatmap(osuFileText, "fast");
 * console.log(beatmap.mode, beatmap.objects.length);
 * ```
 */
export class Beatmap {
    /** Underlying immutable beatmap data structure. */
    public readonly data: BeatmapData;

    /**
     * Parses raw `.osu` text or UTF-8 bytes into a beatmap, or wraps an existing `BeatmapData` object.
     *
     * @param source - `.osu` content as a string or `Uint8Array`, or an already-parsed `BeatmapData` object.
     * @param detail - Parsing detail level (`"fast"` skips non-gameplay sections; `"full"` populates metadata, editor, playback, palette, and samples). Ignored when `source` is already `BeatmapData`.
     */
    constructor(source: BeatmapSource, detail: ParseDetail) {
        if (typeof source === "string")
            this.data = parseBeatmap(source, {detail});
        else if (source instanceof Uint8Array)
            this.data = parseBeatmap(utf8Decoder.decode(source), {detail});
        else
            this.data = source;
    }

    /** Parsing detail level (`"fast"` or `"full"`) used to produce this beatmap. */
    public get detail(): ParseDetail {
        return this.data.detail;
    }

    /** `.osu` file format version detected from the file header (e.g. `14` for legacy, `128` for lazer). */
    public get formatVersion(): number {
        return this.data.formatVersion;
    }

    /** Native osu! game mode declared by the beatmap (`"osu"`, `"taiko"`, `"catch"`, or `"mania"`). */
    public get mode(): GameMode {
        return this.data.mode;
    }

    /** Stack leniency multiplier (`0..1`, stored in float32 precision) controlling object stacking in osu!standard. */
    public get stackLeniency(): number {
        return this.data.stackLeniency;
    }

    /** Whether osu!mania `N+1` special style (turntable/scratch column) is enabled. */
    public get specialStyle(): boolean {
        return this.data.specialStyle;
    }

    /** Clamped difficulty parameters (HP, CS, OD, AR, slider multiplier, slider tick rate). */
    public get difficulty(): DifficultyParams {
        return this.data.difficulty;
    }

    /** Struct-of-arrays timing, velocity, effect, and optional sample-zone tables sorted by timestamp. */
    public get timing(): TimingTable {
        return this.data.timing;
    }

    /** Break intervals sorted chronologically in milliseconds. */
    public get breaks(): readonly BreakSpan[] {
        return this.data.breaks;
    }

    /** Parsed hit objects (circles, sliders, spinners, holds) sorted by start time. */
    public get objects(): readonly MapObject[] {
        return this.data.objects;
    }

    /** Playback and storyboard flags; only populated when parsed with `"full"` detail. */
    public get playback(): PlaybackConfig | undefined {
        return this.data.playback;
    }

    /** Song and beatmap metadata; only populated when parsed with `"full"` detail. */
    public get metadata(): MapMetadata | undefined {
        return this.data.metadata;
    }

    /** Editor preferences and bookmarks; only populated when parsed with `"full"` detail. */
    public get editor(): EditorConfig | undefined {
        return this.data.editor;
    }

    /** Combo and custom skin colour overrides; only populated when parsed with `"full"` detail. */
    public get palette(): ColorPalette | undefined {
        return this.data.palette;
    }

    /**
     * Serializes this beatmap back into an `.osu` file string (format v128, CRLF line endings).
     *
     * @returns Encoded `.osu` file text.
     */
    public encode(): string {
        return encodeBeatmap(this.data);
    }
}

/** Extracts the raw `BeatmapData` from either a {@link Beatmap} instance or a plain `BeatmapData` object. */
export function unwrapBeatmap(input: BeatmapInput): BeatmapData {
    return input instanceof Beatmap ? input.data : input;
}