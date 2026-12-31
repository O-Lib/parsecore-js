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

/**
 * Supported osu! ruleset identifiers:
 * - `"osu"` — osu!standard (mode ID `0`)
 * - `"taiko"` — osu!taiko (mode ID `1`)
 * - `"catch"` — osu!catch (mode ID `2`)
 * - `"mania"` — osu!mania (mode ID `3`)
 */
export type GameMode = "osu" | "taiko" | "catch" | "mania"

/**
 * Beatmap parser detail level:
 * - `"fast"` — parses only fields required for difficulty and performance calculation
 * - `"full"` — additionally parses metadata, editor settings, colors, playback config, and hitsound samples
 */
export type ParseDetail = "fast" | "full"

/** Maps each {@link GameMode} string to its numeric `.osu` Mode ID (`0`–`3`). */
export const MODE_TO_ID: Record<GameMode, 0 | 1 | 2 | 3> = {
    osu: 0,
    taiko: 1,
    catch: 2,
    mania: 3,
};
/** Indexed lookup table mapping numeric `.osu` Mode IDs (`0`–`3`) to {@link GameMode}. */
export const ID_TO_MODE: readonly GameMode[] = ["osu", "taiko", "catch", "mania"] as const;

/**
 * Slider path interpolation curve types encoded in `.osu` files.
 */
export const CurveType = {
    /** Straight-line segments connecting consecutive anchors (`L`). */
    Linear: 0,
    /** Circular arc passing through three anchors (`P`). */
    PerfectCurve: 1,
    /** Piecewise Bézier / B-spline curve (`B`). */
    BSpline: 2,
    /** Centripetal Catmull-Rom spline (`C`, legacy beatmaps). */
    Catmull: 3,
} as const;
/** Numeric slider curve type from {@link CurveType}. */
export type CurveType = (typeof CurveType)[keyof typeof CurveType]

/**
 * Bitmask flags for hitobject hitsounds in `.osu` files (also used by osu!taiko
 * to distinguish Don vs. Kat notes and finishers).
 */
export const SoundFlag = {
    /** No hitsound flags set (`0`). */
    None: 0,
    /** Normal hitsound (`1 << 0`). */
    Normal: 1,
    /** Whistle hitsound (`1 << 1`; Kat in osu!taiko). */
    Whistle: 2,
    /** Finish hitsound (`1 << 2`; large/strong note in osu!taiko). */
    Finish: 4,
    /** Clap hitsound (`1 << 3`; Kat in osu!taiko). */
    Clap: 8,
} as const;
/** Numeric hitsound bitmask flag from {@link SoundFlag}. */
export type SoundFlag = (typeof SoundFlag)[keyof typeof SoundFlag]

/**
 * Pre-song countdown speed modes from the `[General]` section of a `.osu` file.
 */
export const CountdownMode = {
    /** No countdown before the first object (`0`). */
    None: 0,
    /** Normal-speed countdown (`1`). */
    Normal: 1,
    /** Half-speed countdown (`2`). */
    HalfSpeed: 2,
    /** Double-speed countdown (`3`). */
    DoubleSpeed: 3,
} as const;
/** Numeric countdown mode from {@link CountdownMode}. */
export type CountdownMode = (typeof CountdownMode)[keyof typeof CountdownMode]

/**
 * Core beatmap difficulty parameters from the `[Difficulty]` section of a `.osu` file.
 */
export interface DifficultyParams {
    /** HP Drain Rate (`HPDrainRate`, typically `0`–`10`). */
    readonly hp: number;
    /** Circle Size (`CircleSize`; also encodes key count in osu!mania). */
    readonly cs: number;
    /** Overall Difficulty (`OverallDifficulty`, controls hit windows and spinner rate). */
    readonly od: number;
    /** Approach Rate (`ApproachRate`, controls approach circle preempt time). */
    readonly ar: number;
    /** Base slider velocity multiplier in hundreds of osu!px per beat (`SliderMultiplier`). */
    readonly sliderMultiplier: number;
    /** Number of slider ticks generated per beat (`SliderTickRate`). */
    readonly sliderTickRate: number;
}

/**
 * Non-gameplay break interval parsed from the `[Events]` section.
 */
export interface BreakSpan {
    /** Break start timestamp in milliseconds. */
    readonly startTime: number;
    /** Break end timestamp in milliseconds. */
    readonly endTime: number;
}

/**
 * Structure-of-Arrays (SoA) table of beatmap timing, velocity, and effect
 * control points sorted ascending by timestamp for fast binary search.
 */
export interface TimingTable {
    /** Timestamps (ms) of uninherited timing points (BPM changes). */
    readonly beatTimes: Float64Array;
    /** Beat durations (ms per beat, i.e., `60000 / BPM`) parallel to {@link beatTimes}. */
    readonly beatLengths: Float64Array;
    /** Time signature numerators (beats per measure) parallel to {@link beatTimes}. */
    readonly meters: Int32Array;
    /** Non-zero flags indicating the first barline is omitted, parallel to {@link beatTimes}. */
    readonly omitFirstBarLines: Uint8Array;
    /** Timestamps (ms) of inherited slider-velocity control points. */
    readonly velocityTimes: Float64Array;
    /** Slider velocity multipliers parallel to {@link velocityTimes}. */
    readonly velocityMultipliers: Float64Array;
    /** Non-zero flags indicating slider ticks are generated, parallel to {@link velocityTimes}. */
    readonly generateTicks: Uint8Array;
    /** Timestamps (ms) of effect control points (Kiai / scroll speed changes). */
    readonly effectTimes: Float64Array;
    /** Non-zero flags indicating Kiai time is active, parallel to {@link effectTimes}. */
    readonly kiaiFlags: Uint8Array;
    /** Scroll speed multipliers parallel to {@link effectTimes}. */
    readonly scrollSpeeds: Float64Array;
    /** Audio sample bank/volume zones (populated only in `"full"` parse mode). */
    readonly sampleZones?: readonly SampleZone[];
}

/**
 * Audio sample bank and volume configuration active from a timing point onward
 * (populated only in `"full"` parse mode).
 */
export interface SampleZone {
    /** Activation timestamp in milliseconds. */
    readonly time: number;
    /** Sample set name (e.g., `"normal"`, `"soft"`, `"drum"`). */
    readonly bank: string;
    /** Sample volume percentage (`0`–`100`). */
    readonly volume: number;
    /** Custom sample index (`0` for default, `>= 1` for beatmap-bundled samples). */
    readonly customBank: number;
}

/**
 * Resolved hitsound sample entry attached to a hit object or slider node
 * (populated only in `"full"` parse mode).
 */
export interface AudioSample {
    /** Sample name (e.g., `"hitnormal"`, `"hitwhistle"`, `"hitfinish"`, `"hitclap"`). */
    readonly name: string;
    /** Sample set bank (e.g., `"normal"`, `"soft"`, `"drum"`). */
    readonly bank: string;
    /** Optional custom bank numeric suffix string. */
    readonly suffix?: string;
    /** Playback volume percentage (`0`–`100`). */
    readonly volume: number;
    /** Optional custom hitsound filename overriding bank/name lookup. */
    readonly filename?: string;
}

/**
 * Single control point along a slider's path, stored relative to the slider's
 * head position `(0, 0)`.
 */
export interface CurveAnchor {
    /** Relative X offset from the slider head in osu!px. */
    readonly x: number;
    /** Relative Y offset from the slider head in osu!px. */
    readonly y: number;
    /** Segment curve type starting at this anchor, if this anchor begins a new segment. */
    readonly curve?: CurveType;
    /** Optional B-spline degree when `curve === CurveType.BSpline`. */
    readonly degree?: number;
}

/**
 * Fields common to all parsed beatmap hit objects.
 */
export interface MapObjectBase {
    /** Object start timestamp in milliseconds. */
    readonly startTime: number;
    /** Playfield X coordinate in osu!px (`0`–`512`). */
    readonly x: number;
    /** Playfield Y coordinate in osu!px (`0`–`384`). */
    readonly y: number;
    /** Whether this object begins a new combo color/numbering sequence. */
    readonly newCombo: boolean;
    /** Number of additional combo colors to skip when `newCombo` is `true`. */
    readonly comboOffset: number;
    /** Bitwise OR of {@link SoundFlag} values for this object's hitsounds. */
    readonly soundFlags: number;
    /** Effective slider velocity multiplier active at `startTime`. */
    readonly sliderVelocity: number;
    /** Whether slider ticks are enabled at `startTime`. */
    readonly generateTicks: boolean;
    /** Resolved hitsound samples (populated only in `"full"` parse mode). */
    readonly samples?: readonly AudioSample[];
}

/**
 * Hit circle object (standard circle, taiko hit, catch fruit, or mania single note).
 */
export interface CircleObject extends MapObjectBase {
    /** Discriminant identifying this object as a circle. */
    readonly kind: "circle";
}

/**
 * Slider object (standard slider, taiko drumroll, catch juice stream, or mania hold conversion source).
 */
export interface SliderObject extends MapObjectBase {
    /** Discriminant identifying this object as a slider. */
    readonly kind: "slider";
    /** Number of additional reverse passes (`0` means a single pass / `spanCount = 1`). */
    readonly repeats: number;
    /** Target path length in osu!px specified in the `.osu` file, if present. */
    readonly expectedDistance?: number;
    /** Path control points relative to the slider head `(0, 0)`. */
    readonly anchors: readonly CurveAnchor[];
    /** Per-node hitsound bitmasks (`repeats + 2` entries for head, reverses, and tail). */
    readonly nodeSoundFlags?: readonly number[];
    /** Per-node resolved hitsound samples (populated only in `"full"` parse mode). */
    readonly nodeSamples?: readonly (readonly AudioSample[])[];
}

/**
 * Spinner object (standard spinner, taiko swell, or catch banana shower).
 */
export interface SpinnerObject extends MapObjectBase {
    /** Discriminant identifying this object as a spinner. */
    readonly kind: "spinner";
    /** Spinner end timestamp in milliseconds. */
    readonly endTime: number;
}

/**
 * osu!mania hold (long) note object.
 */
export interface HoldObject extends MapObjectBase {
    /** Discriminant identifying this object as a mania hold note. */
    readonly kind: "hold";
    /** Hold note release timestamp in milliseconds. */
    readonly endTime: number;
}

/**
 * Discriminated union of all parsed hit object kinds in a beatmap.
 */
export type MapObject = CircleObject | SliderObject | SpinnerObject | HoldObject

/**
 * Descriptive metadata from the `[Metadata]` and `[General]`/`[Events]` sections
 * (populated only in `"full"` parse mode).
 */
export interface MapMetadata {
    /** Romanized song title. */
    readonly title: string;
    /** Original Unicode song title. */
    readonly titleUnicode: string;
    /** Romanized song artist. */
    readonly artist: string;
    /** Original Unicode song artist. */
    readonly artistUnicode: string;
    /** Beatmap creator (mapper) username. */
    readonly creator: string;
    /** Difficulty name (`Version`). */
    readonly version: string;
    /** Original media source (e.g., anime, game, album). */
    readonly source: string;
    /** Space-separated search tags. */
    readonly tags: string;
    /** Online beatmap ID (`0` if unsubmitted/unset). */
    readonly beatmapId: number;
    /** Online beatmapset ID (`-1` or `0` if unsubmitted/unset). */
    readonly beatmapSetId: number;
    /** Audio filename relative to the beatmap directory. */
    readonly audioFile: string;
    /** Background image filename relative to the beatmap directory. */
    readonly backgroundFile: string;
    /** Song preview offset in milliseconds (`-1` if unset). */
    readonly previewTime: number;
}

/**
 * Beatmap editor settings from the `[Editor]` section (populated only in `"full"` parse mode).
 */
export interface EditorConfig {
    /** Editor bookmark timestamps in milliseconds. */
    readonly bookmarks: readonly number[];
    /** Distance snap multiplier. */
    readonly distanceSpacing: number;
    /** Beat snap divisor (e.g., `4` for 1/4 snap). */
    readonly beatDivisor: number;
    /** Playfield grid size in osu!px. */
    readonly gridSize: number;
    /** Editor timeline zoom level. */
    readonly timelineZoom: number;
    /** Editor slider velocity preset multipliers. */
    readonly sliderVelocityPresets: readonly number[];
}

/**
 * 8-bit-per-channel RGBA color tuple (`0`–`255`).
 */
export interface ColorRGBA {
    /** Red channel (`0`–`255`). */
    readonly r: number;
    /** Green channel (`0`–`255`). */
    readonly g: number;
    /** Blue channel (`0`–`255`). */
    readonly b: number;
    /** Alpha channel (`0`–`255`). */
    readonly a: number;
}

/**
 * Custom combo and skin color overrides from the `[Colours]` section
 * (populated only in `"full"` parse mode).
 */
export interface ColorPalette {
    /** Ordered list of combo colors (`Combo1`..`Combo8`). */
    readonly combo: readonly ColorRGBA[];
    /** Named custom colors (e.g., `SliderTrackOverride`, `SliderBorder`). */
    readonly custom: Readonly<Record<string, ColorRGBA>>;
}

/**
 * General playback and presentation flags from the `[General]` section
 * (populated only in `"full"` parse mode).
 */
export interface PlaybackConfig {
    /** Silent lead-in time before audio starts, in milliseconds. */
    readonly audioLeadIn: number;
    /** Whether letterboxing is shown during break periods. */
    readonly letterboxInBreaks: boolean;
    /** Whether the storyboard supports 16:9 widescreen aspect ratios. */
    readonly widescreenStoryboard: boolean;
    /** Whether to display an epilepsy warning before gameplay. */
    readonly epilepsyWarning: boolean;
    /** Whether hitsound pitch scales with playback rate (`DT`/`HT`). */
    readonly samplesMatchPlaybackRate: boolean;
    /** Pre-song countdown speed setting. */
    readonly countdown: CountdownMode;
    /** Number of beats to offset the countdown before the first object. */
    readonly countdownOffset: number;
}

/**
 * Complete parsed representation of a `.osu` beatmap file.
 */
export interface BeatmapData {
    /** Detail level used when parsing (`"fast"` or `"full"`). */
    readonly detail: ParseDetail;
    /** `.osu` file format version (e.g., `14` for osu!stable, `128` for lazer). */
    readonly formatVersion: number;
    /** Native game mode declared in the beatmap's `[General]` section. */
    readonly mode: GameMode;
    /** osu!standard hitobject stacking leniency multiplier (`0`–`1`, default `0.7`). */
    readonly stackLeniency: number;
    /** Whether osu!mania `SpecialStyle` (N+1 scratch/turntable layout) is enabled. */
    readonly specialStyle: boolean;
    /** Base beatmap difficulty settings. */
    readonly difficulty: DifficultyParams;
    /** Sorted SoA timing, slider velocity, and effect control-point tables. */
    readonly timing: TimingTable;
    /** Non-gameplay break spans sorted by start time. */
    readonly breaks: readonly BreakSpan[];
    /** Parsed hit objects in beatmap order. */
    readonly objects: readonly MapObject[];
    /** General playback configuration (present only when `detail === "full"`). */
    readonly playback?: PlaybackConfig;
    /** Song and beatmap metadata (present only when `detail === "full"`). */
    readonly metadata?: MapMetadata;
    /** Editor settings (present only when `detail === "full"`). */
    readonly editor?: EditorConfig;
    /** Custom combo and slider colors (present only when `detail === "full"`). */
    readonly palette?: ColorPalette;
}
