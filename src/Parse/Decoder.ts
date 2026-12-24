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

import {readFile} from "node:fs/promises";
import {CountdownType} from "../Enums/CountdownType";
import {LegacyEffectFlags} from "../Enums/LegacyEffectFlags";
import {LegacyEventType} from "../Enums/LegacyEventType";
import {LegacyHitObjectType} from "../Enums/LegacyHitObjectType";
import {LegacyHitSoundType} from "../Enums/LegacyHitSoundType";
import {LegacySampleBank} from "../Enums/LegacySampleBank";
import {Section} from "../Enums/Section";
import {isHasComboColours} from "../Interfaces/HasComboColours";
import {isHasCustomColours} from "../Interfaces/HasCustomColours";
import {isHasGenerateTicks} from "../Interfaces/HitObjects/HasGenerateTicks";
import {isHasRepeats, spanCount} from "../Interfaces/HitObjects/HasRepeats";
import {isHasSliderVelocity} from "../Interfaces/HitObjects/HasSliderVelocity";
import {
    ConvertCircle,
    ConvertHitObject,
    ConvertHold,
    ConvertSlider,
    ConvertSpinner
} from "../Ruleset/Objects/ConvertHitObject";
import type {HitObject} from "../Ruleset/Objects/HitObject";
import {PathControlPoint} from "../Ruleset/Objects/Slider/PathControlPoint";
import {PathType} from "../Ruleset/Objects/Slider/PathType";
import {SliderPath} from "../Ruleset/Objects/Slider/SliderPath";
import {RulesetInfo} from "../Ruleset/RulesetInfo";
import {toF32, toInt, tryParseInt} from "../Utils/ConvertNumber";
import {hasFlag, parseEnum, tryParseEnum} from "../Utils/Enum";
import {clamp} from "../Utils/MathUtils";
import {MAX_COORDINATE_VALUE, parseFloat32, parseInt32, parseNumber} from "../Utils/Parsing";
import {almostEquals, almostEqualsF32} from "../Utils/Precision";
import {Vector2} from "../Utils/Vector2";
import {FileHitSampleInfo, HitSampleInfo, LegacyHitSampleInfo} from "./Audio";
import {Beatmap} from "./Beatmap";
import {BeatmapEncoder} from "./Encoder";
import type {BeatmapDifficulty} from "./Sections/BeatmapDifficulty";
import {LegacyControlPointInfo} from "./Sections/ControlPointInfo";
import type {ControlPoint} from "./Sections/ControlPoints/ControlPoint";
import {DifficultyControlPoint} from "./Sections/ControlPoints/DifficultyControlPoint";
import {EffectControlPoint} from "./Sections/ControlPoints/EffectControlPoint";
import {LegacySampleControlPoint, SampleControlPoint} from "./Sections/ControlPoints/SampleControlPoint";
import {TimingControlPoint} from "./Sections/ControlPoints/TimingControlPoint";
import {BreakPeriod} from "./Timing/BreakPeriod";
import {TimeSignature} from "./Timing/TimeSignature";

type ControlPointConstructor = abstract new (...args: unknown[]) => ControlPoint

/**
 * Abstract base decoder for section-oriented osu! text formats (such as `.osu` beatmaps and `.osb` storyboards).
 *
 * @typeParam T - Output object type populated during decoding.
 */
export abstract class Decoder<T> {
    /** Latest legacy osu! file format version (`v14`). */
    public static readonly latest_version = 14;
    /** Maximum number of `Combo1`–`Combo8` colors recognized in the `[Colours]` section. */
    public static readonly max_combo_colour_count = 8;

    /**
     * Initializes the decoder for a specific osu! file format version.
     *
     * @param formatVersion - Numeric format version parsed from the file header.
     */
    protected constructor(
        protected formatVersion: number
    ) {
    }

    /** Creates a fresh output instance to be populated by {@link parseSource}. */
    public abstract createTemplateObject(): T;

    /**
     * Iterates through raw file lines, tracks `[Section]` headers, strips comments outside `[Metadata]`,
     * and dispatches each non-empty line to {@link parseLine}.
     * Malformed lines that throw during {@link parseLine} are silently ignored.
     *
     * @param source - Lines of the source file to decode.
     * @param output - Target object populated in place.
     */
    protected parseSource(source: string[], output: T): void {
        let section = Section.General;

        for (let line of source) {
            if (this.shouldSkipLine(line))
                continue;

            if (section !== Section.Metadata)
                line = this.stripComments(line);

            line = line.trimEnd();

            if (line.startsWith("[") && line.endsWith("]")) {
                const parsed = tryParseEnum(Section, line.slice(1, -1));

                if (parsed === undefined) {
                    section = Section.None;
                    continue;
                }

                section = parsed;
                continue;
            }

            try {
                this.parseLine(output, section, line);
            } catch (_e) {
            }
        }
    }

    /**
     * Decodes a single line belonging to `section` into `output`.
     * The base implementation handles `[Colours]`; subclasses override this to support additional sections.
     *
     * @param output - Target object being populated.
     * @param section - Active file section.
     * @param line - Trimmed content line with comments removed (except in `[Metadata]`).
     */
    protected parseLine(output: T, section: Section, line: string): void {
        switch (section) {
            case Section.Colours:
                this.parseColours(output, line, false);
                return;
        }
    }

    /**
     * Returns `true` if `line` is blank or begins with a `//` comment.
     *
     * @param line - Raw source line to inspect.
     */
    protected shouldSkipLine(line: string): boolean {
        return !line.trim() || line.trimStart().startsWith("//");
    }

    /**
     * Removes a trailing inline `//` comment from `line` when `//` appears after index `0`.
     *
     * @param line - Source line to strip.
     */
    protected stripComments(line: string): string {
        const index = line.indexOf("//");

        if (index > 0)
            return line.slice(0, index);

        return line;
    }

    /**
     * Splits a `Key: Value` line on the first colon and trims whitespace from both sides.
     * Returns an empty value string when no colon is present.
     *
     * @param line - Key-value line to split.
     */
    protected splitKeyVal(line: string): KeyValue<string, string> {
        const split = line.trim();
        const index = split.indexOf(":");

        if (index === -1)
            return new KeyValue<string, string>(split, "");

        return new KeyValue<string, string>(
            split.slice(0, index).trim(),
            split.slice(index + 1).trim()
        );
    }

    /**
     * Normalizes an osu! asset path by collapsing double backslashes, stripping surrounding quotes,
     * and converting backslashes to forward slashes.
     *
     * @param path - Raw filename token from the file.
     */
    protected cleanFilename(path: string): string {
        return path
            .replaceAll("\\\\", "\\")
            .replace(/^"+|"+$/g, "")
            .replaceAll("\\", "/");
    }

    /**
     * Parses a `[Colours]` entry into a {@link Color4} and stores it on `output`
     * as either a combo color (`Combo1`–`Combo8`) or a named custom color.
     *
     * @param output - Target object implementing combo or custom color interfaces.
     * @param line - Key-value color entry (`Key: R,G,B[,A]`).
     * @param allowAlpha - Whether a fourth alpha channel component is read rather than forced to `255`.
     */
    protected parseColours(output: T, line: string, allowAlpha: boolean): void {
        const pair = this.splitKeyVal(line);
        const split = pair.value.split(",");
        const colour = this.convertToColor4(split, allowAlpha, pair);

        const comboIndex = pair.key.startsWith("Combo")
            ? tryParseInt(pair.key.slice(5))
            : undefined;

        const isCombo = comboIndex !== undefined
            && comboIndex >= 1
            && comboIndex <= Decoder.max_combo_colour_count;

        if (isCombo) {
            if (!isHasComboColours(output))
                return;

            output.customComboColours.push(colour);
        } else {
            if (!isHasCustomColours(output))
                return;

            output.customColours[pair.key] = colour;
        }
    }

    /**
     * Converts 3 or 4 comma-separated byte strings (`0`–`255`) into a normalized {@link Color4}.
     *
     * @param split - Comma-split channel values.
     * @param allowAlpha - Whether to parse the fourth channel as alpha instead of defaulting to `255`.
     * @param pair - Original key-value pair referenced in validation error messages.
     * @throws If the channel count is not 3 or 4 or any channel falls outside `0`–`255`.
     */
    private convertToColor4(split: string[], allowAlpha: boolean, pair: KeyValue<string, string>): Color4 {
        if (split.length !== 3 && split.length !== 4)
            throw new Error(`Color in incorrect format (R, G, B, A): ${pair.value}`);

        const parseByte = (raw: string): number => {
            const value = tryParseInt(raw);
            if (value === undefined || value < 0 || value > 255)
                throw new Error("Color must be a number between 0 and 255.");
            return value;
        };

        const r = parseByte(split[0]);
        const g = parseByte(split[1]);
        const b = parseByte(split[2]);
        const a = allowAlpha && split.length === 4 ? parseByte(split[3]) : 255;

        return new Color4(r, g, b, a);
    }
}

/** Decodes `.osu` beatmap text files (both legacy stable formats and osu!lazer `v128+`) into {@link Beatmap} instances. */
export class BeatmapDecoder extends Decoder<Beatmap> {
    /** Timing offset in milliseconds added to timestamps in beatmaps older than format version `5`. */
    public readonly early_version_timing_offset = 24;
    /** Leniency window in milliseconds added when resolving sample control points for hit objects and slider nodes. */
    public static readonly control_point_leniency = 5;
    /** Maximum clamped key count (`CircleSize`) permitted for osu!mania beatmaps. */
    public readonly max_mania_key_count = 18;

    private _beatmap!: Beatmap;
    private _defaultSampleBank: LegacySampleBank = LegacySampleBank.Normal;
    private _defaultSampleVolume: number = 100;
    private readonly _offset: number;
    private readonly _pendingControlPoints: ControlPoint[] = [];
    private readonly _pendingControlPointTypes = new Set<ControlPointConstructor>();
    private _pendingControlPointsTime: number = 0;
    private _hasApproachRate: boolean = false;
    private _firstObject: boolean = true;
    private _lastObject?: ConvertHitObject;

    /** Whether to apply {@link early_version_timing_offset} to beatmaps with format version `< 5`. */
    public applyOffsets: boolean = true;

    /**
     * Creates a beatmap decoder configured for a specific `.osu` format version.
     *
     * @param version - Numeric osu! file format version (defaults to {@link latest_version}).
     */
    constructor(version = BeatmapDecoder.latest_version) {
        super(version);
        this._offset = this.formatVersion < 5 ? this.early_version_timing_offset : 0;
    }

    /**
     * Decodes a `.osu` beatmap from its full text contents, auto-detecting the format version header
     * and stripping any leading UTF-8 BOM.
     *
     * @param text - Complete `.osu` file contents.
     */
    public static fromText(text: string): Beatmap {
        const source = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
        let version = BeatmapDecoder.latest_version;
        const version_re = /^osu file format v(\d+)$/;

        for (const line of source) {
            const match = version_re.exec(line.trim());

            if (match) {
                version = toInt(match[1]);
                break;
            }
        }

        const decoder = new BeatmapDecoder(version);
        return decoder.decode(source);
    }

    /**
     * Reads a `.osu` file from disk as UTF-8 and decodes it into a {@link Beatmap}.
     *
     * @param path - Filesystem path to the `.osu` beatmap file.
     */
    public static async fromPath(path: string): Promise<Beatmap> {
        const text = (await readFile(path, "utf-8")).replace(/^\uFEFF/, "");
        return BeatmapDecoder.fromText(text);
    }

    /** Creates a blank {@link Beatmap} initialized with a {@link LegacyControlPointInfo} container. */
    public override createTemplateObject(): Beatmap {
        const beatmap = new Beatmap();
        beatmap.controlPoints = new LegacyControlPointInfo();

        return beatmap;
    }

    /**
     * Creates a template beatmap and parses all provided source lines into it.
     *
     * @param source - Lines of the `.osu` file.
     */
    protected decode(source: string[]): Beatmap {
        const output = this.createTemplateObject();
        this.parseSource(source, output);

        return output;
    }

    /**
     * Decodes all `.osu` sections into `output`, clamps difficulty parameters, flushes pending control points,
     * sorts breaks and hit objects chronologically, marks post-break new combos, and applies control-point
     * defaults and samples to every hit object.
     *
     * @param source - Lines of the `.osu` file.
     * @param output - Target beatmap populated in place.
     */
    protected override parseSource(source: string[], output: Beatmap) {
        this._beatmap = output;
        this._beatmap.version = this.formatVersion;
        this._beatmap.widescreenStoryboard = false;
        this._beatmap.beatmapInfo.ruleset = RulesetInfo.getRulesetInfo(0) ?? this._beatmap.beatmapInfo.ruleset;

        super.parseSource(source, output);
        this.applyDifficultyRestrictions(output.difficulty, output);
        this.flushPendingPoints();

        this._beatmap.breaks.sort((b1, b2) => b1.startTime - b2.startTime);
        this._beatmap.hitObjects = this._beatmap.hitObjects.sort(
            (h1, h2) => h1.startTime - h2.startTime
        );

        this.postProcessBreaks(this._beatmap);

        for (const hitObject of this._beatmap.hitObjects) {
            this.applyDefaults(hitObject);
            this.applySamples(hitObject);
        }
    }

    /**
     * Routes a line from `[General]`, `[Editor]`, `[Metadata]`, `[Difficulty]`, `[Events]`,
     * `[TimingPoints]`, or `[HitObjects]` to its section parser, delegating remaining sections
     * to {@link Decoder.parseLine}.
     *
     * @param output - Target beatmap being populated.
     * @param section - Active `.osu` file section.
     * @param line - Content line to parse.
     */
    protected override parseLine(output: Beatmap, section: Section, line: string) {
        switch (section) {
            case Section.General:
                this.parseGeneral(line);
                return;

            case Section.Editor:
                this.parseEditor(line);
                return;

            case Section.Metadata:
                this.parseMetadata(line);
                return;

            case Section.Difficulty:
                this.parseDifficulty(line);
                return;

            case Section.Events:
                this.parseEvent(line);
                return;

            case Section.TimingPoints:
                this.parseTimingPoint(line);
                return;

            case Section.HitObjects:
                this.parseHitObject(line);
                return;
        }

        super.parseLine(output, section, line);
    }

    /** Parses a `[General]` key-value line covering audio settings, playback flags, countdowns, default samples, and ruleset mode. */
    private parseGeneral(line: string): void {
        const pair = this.splitKeyVal(line);
        const metadata = this._beatmap.beatmapInfo.metadata;

        switch (pair.key) {
            case "AudioFilename":
                metadata.audioFile = pair.value.replaceAll("\\", "/");
                break;

            case "AudioLeadIn":
                this._beatmap.audioLeadIn = parseInt32(pair.value);
                break;

            case "PreviewTime": {
                const time = parseInt32(pair.value);
                metadata.previewTime = time === -1 ? time : this.getOffsetTime(time);
                break;
            }

            case "SampleSet":
                this._defaultSampleBank = parseEnum(LegacySampleBank, pair.value);
                break;

            case "SampleVolume":
                this._defaultSampleVolume = parseInt32(pair.value);
                break;

            case "StackLeniency":
                this._beatmap.stackLeniency = parseFloat32(pair.value);
                break;

            case "Mode": {
                const id = parseInt32(pair.value);
                const ruleset = RulesetInfo.getRulesetInfo(id);

                if (ruleset === undefined)
                    throw new Error(`Invalid Ruleset: ${id}`);

                this._beatmap.beatmapInfo.ruleset = ruleset;
                break;
            }

            case "LetterboxInBreaks":
                this._beatmap.letterboxInBreaks = parseInt32(pair.value) === 1;
                break;

            case "SpecialStyle":
                this._beatmap.specialStyle = parseInt32(pair.value) === 1;
                break;

            case "WidescreenStoryboard":
                this._beatmap.widescreenStoryboard = parseInt32(pair.value) === 1;
                break;

            case "EpilepsyWarning":
                this._beatmap.epilepsyWarning = parseInt32(pair.value) === 1;
                break;

            case "SamplesMatchPlaybackRate":
                this._beatmap.samplesMatchPlaybackRate = parseInt32(pair.value) === 1;
                break;

            case "Countdown":
                this._beatmap.countdown = parseEnum(CountdownType, pair.value);
                break;

            case "CountdownOffset":
                this._beatmap.countdownOffset = parseInt32(pair.value);
                break;
        }
    }

    /** Parses an `[Editor]` key-value line covering bookmarks, slider velocity presets, spacing, beat divisor, grid size, and timeline zoom. */
    private parseEditor(line: string): void {
        const pair = this.splitKeyVal(line);

        switch (pair.key) {
            case "Bookmarks": {
                this._beatmap.bookmarks = pair.value.split(",").flatMap(v => {
                    const value = tryParseInt(v);
                    return value !== undefined ? [value] : [];
                });
                break;
            }

            case "VelocityPresets": {
                this._beatmap.sliderVelocityPresets = pair.value.split(",").flatMap(v => {
                    const trimmed = v.trim();
                    if (trimmed === "" || /^[+-]?0[xbo]/i.test(trimmed))
                        return [];

                    const value = Number(trimmed);
                    return Number.isFinite(value) ? [value] : [];
                });
                break;
            }

            case "DistanceSpacing":
                this._beatmap.distanceSpacing = Math.max(0, parseNumber(pair.value));
                break;

            case "BeatDivisor":
                this._beatmap.beatmapInfo.beatDivisor = clamp(parseInt32(pair.value), 1, 64);
                break;

            case "GridSize":
                this._beatmap.gridSize = parseInt32(pair.value);
                break;

            case "TimelineZoom":
                this._beatmap.timelineZoom = Math.max(0, parseNumber(pair.value));
                break;
        }
    }

    /** Parses a `[Metadata]` key-value line covering titles, artists, creator, difficulty name, source, tags, and online IDs. */
    private parseMetadata(line: string): void {
        const pair = this.splitKeyVal(line);
        const metadata = this._beatmap.beatmapInfo.metadata;

        switch (pair.key) {
            case "Title":
                metadata.title = pair.value;
                break;

            case "TitleUnicode":
                metadata.titleUnicode = pair.value;
                break;

            case "Artist":
                metadata.artist = pair.value;
                break;

            case "ArtistUnicode":
                metadata.artistUnicode = pair.value;
                break;

            case "Creator":
                metadata.author = pair.value;
                break;

            case "Version":
                this._beatmap.beatmapInfo.difficultyName = pair.value;
                break;

            case "Source":
                metadata.source = pair.value;
                break;

            case "Tags":
                metadata.tags = pair.value;
                break;

            case "BeatmapID":
                this._beatmap.beatmapInfo.id = parseInt32(pair.value);
                break;

            case "BeatmapSetID":
                this._beatmap.beatmapInfo.setID = parseInt32(pair.value);
                break;
        }
    }

    /**
     * Parses a `[Difficulty]` key-value line, mirroring `OverallDifficulty` into `ApproachRate`
     * until an explicit `ApproachRate` entry is encountered.
     */
    private parseDifficulty(line: string): void {
        const pair = this.splitKeyVal(line);
        const difficulty = this._beatmap.difficulty;

        switch (pair.key) {
            case "HPDrainRate":
                difficulty.drainRate = parseFloat32(pair.value);
                break;

            case "CircleSize":
                difficulty.circleSize = parseFloat32(pair.value);
                break;

            case "OverallDifficulty":
                difficulty.overallDifficulty = parseFloat32(pair.value);

                if (!this._hasApproachRate)
                    difficulty.approachRate = difficulty.overallDifficulty;

                break;

            case "ApproachRate":
                difficulty.approachRate = parseFloat32(pair.value);
                this._hasApproachRate = true;
                break;

            case "SliderMultiplier":
                difficulty.sliderMultiplier = parseNumber(pair.value);
                break;

            case "SliderTickRate":
                difficulty.sliderTickRate = parseNumber(pair.value);
                break;
        }
    }

    /** Parses an `[Events]` line for beatmap backgrounds (including legacy video/sprite fallbacks) and break periods. */
    private parseEvent(line: string): void {
        const split = line.split(",");
        const type = tryParseEnum(LegacyEventType, split[0]);

        if (type !== undefined) {
            switch (type) {
                case LegacyEventType.Sprite:
                    if (this._beatmap.beatmapInfo.metadata.backgroundFile === "")
                        this._beatmap.beatmapInfo.metadata.backgroundFile = this.cleanFilename(split[3]);

                    break;

                case LegacyEventType.Video: {
                    const videoExtension = [".mp4", ".mov", ".avi", ".flv", ".mpg", ".wmv", ".m4v"];

                    const filename = this.cleanFilename(split[2]);
                    const dot = filename.lastIndexOf(".");
                    const extension = dot > 0 ? filename.slice(dot).toLowerCase() : "";

                    if (!videoExtension.includes(extension))
                        this._beatmap.beatmapInfo.metadata.backgroundFile = filename;

                    break;
                }

                case LegacyEventType.Background:
                    this._beatmap.beatmapInfo.metadata.backgroundFile = this.cleanFilename(split[2]);
                    break;

                case LegacyEventType.Break: {
                    const start = this.getOffsetTime(parseNumber(split[1]));
                    const end = Math.max(start, this.getOffsetTime(parseNumber(split[2])));

                    this._beatmap.breaks.push(new BreakPeriod(start, end));
                    break;
                }
            }
        }
    }

    /** Parses a `[TimingPoints]` CSV line into timing, difficulty, effect, and legacy sample control points queued at its timestamp. */
    private parseTimingPoint(line: string): void {
        const split = line.split(",");
        const time = this.getOffsetTime(parseNumber(split[0].trim()));
        const beatLength = parseNumber(split[1].trim(), undefined, true);
        const speedMultiplier = beatLength < 0 ? 100 / -beatLength : 1;

        let timeSignature = TimeSignature.quadruple;
        if (split.length >= 3)
            timeSignature = split[2][0] === "0" ? TimeSignature.quadruple : new TimeSignature(parseInt32(split[2]));

        let sampleSet = this._defaultSampleBank;
        if (split.length >= 4)
            sampleSet = parseInt32(split[3]) as LegacySampleBank;

        let customSampleBank = 0;
        if (split.length >= 5)
            customSampleBank = parseInt32(split[4]);

        let sampleVolume = this._defaultSampleVolume;
        if (split.length >= 6)
            sampleVolume = parseInt32(split[5]);

        let timingChange = true;
        if (split.length >= 7)
            timingChange = split[6][0] === "1";

        let kiaiMode = false;
        let omitFirstBarSignature = false;

        if (split.length >= 8) {
            const effectFlags = parseInt32(split[7]) as LegacyEffectFlags;
            kiaiMode = hasFlag(effectFlags, LegacyEffectFlags.Kiai);
            omitFirstBarSignature = hasFlag(effectFlags, LegacyEffectFlags.OmitFirstBarLine);
        }

        let stringSampleSet = (LegacySampleBank[sampleSet] ?? String(sampleSet)).toLowerCase();
        if (stringSampleSet === "none")
            stringSampleSet = "normal";

        if (timingChange) {
            if (Number.isNaN(beatLength))
                return;

            const controlPoint = new TimingControlPoint();
            controlPoint.beatLength = beatLength;
            controlPoint.timeSignature = timeSignature;
            controlPoint.omitFirstBarLine = omitFirstBarSignature;

            this.addControlPoint(time, controlPoint, true);
        }

        const difficultyPoint = new DifficultyControlPoint();
        difficultyPoint.generateTicks = !Number.isNaN(beatLength);
        difficultyPoint.sliderVelocity = speedMultiplier;

        this.addControlPoint(time, difficultyPoint, timingChange);

        const rulesetID = this._beatmap.beatmapInfo.ruleset.ID;

        const effectPoint = new EffectControlPoint();
        effectPoint.kiaiMode = kiaiMode;

        if (rulesetID === 1 || rulesetID === 3)
            effectPoint.scrollSpeed = speedMultiplier;

        this.addControlPoint(time, effectPoint, timingChange);

        const legacySP = new LegacySampleControlPoint();
        legacySP.sampleBank = stringSampleSet;
        legacySP.sampleVolume = sampleVolume;
        legacySP.customSampleBank = customSampleBank;

        this.addControlPoint(time, legacySP, timingChange);
    }

    /**
     * Parses a `[HitObjects]` CSV line into a {@link ConvertCircle}, {@link ConvertSlider},
     * {@link ConvertSpinner}, or {@link ConvertHold}, including curve paths, repeats, per-node hit sounds,
     * and custom sample banks.
     */
    private parseHitObject(line: string): void {
        const split = line.split(",");

        const x = clamp(parseFloat32(split[0], MAX_COORDINATE_VALUE), 0, 512);
        const y = clamp(parseFloat32(split[1], MAX_COORDINATE_VALUE), 0, 512);
        const vec = this.formatVersion >= BeatmapEncoder.FIRST_LAZER_VERSION ? new Vector2(x, y) : new Vector2(toInt(x), toInt(y));

        const offset = this.getOffsetTime();
        const startTime = parseNumber(split[2]) + offset;
        let type = parseInt32(split[3]) as LegacyHitObjectType;

        const comboOffset = toInt(type & LegacyHitObjectType.ComboOffset) >> 4;
        type &= ~LegacyHitObjectType.ComboOffset;

        const combo = hasFlag(type, LegacyHitObjectType.NewCombo);
        type &= ~LegacyHitObjectType.NewCombo;

        const soundType = parseInt32(split[4]) as LegacyHitSoundType;
        const bankInfo = new SampleBankInfo();

        let hitObject: ConvertHitObject | undefined;
        if (hasFlag(type, LegacyHitObjectType.Circle)) {
            const circle = new ConvertCircle();
            circle.position = vec;
            circle.newCombo = this._firstObject || this._lastObject instanceof ConvertSpinner || combo;
            circle.comboOffset = combo ? comboOffset : 0;

            this._lastObject = circle;
            hitObject = circle;

            if (split.length > 5)
                this.readCustomSampleBanks(split[5], bankInfo);
        } else if (hasFlag(type, LegacyHitObjectType.Slider)) {
            let length: number | undefined;
            let repeatCount = parseInt32(split[6]);

            if (repeatCount > 9000)
                throw new Error("Repeat count is too high.");

            repeatCount = Math.max(0, repeatCount - 1);

            if (split.length > 7) {
                length = Math.max(0, parseNumber(split[7], MAX_COORDINATE_VALUE));

                if (length === 0)
                    length = undefined;
            }

            const nodes = repeatCount + 2;
            const nodeSoundTypes: LegacyHitSoundType[] = [];

            for (let i = 0; i < nodes; i++)
                nodeSoundTypes.push(soundType);

            if (split.length > 8 && split[8].length > 0) {
                const adds = split[8].split("|");

                for (let i = 0; i < nodes; i++) {
                    if (i >= adds.length)
                        break;

                    const sound = tryParseInt(adds[i]) ?? 0;
                    nodeSoundTypes[i] = sound as LegacyHitSoundType;
                }
            }

            if (split.length > 10)
                this.readCustomSampleBanks(split[10], bankInfo, true);

            const nodeBanksInfos: SampleBankInfo[] = [];

            for (let i = 0; i < nodes; i++)
                nodeBanksInfos.push(bankInfo.clone());

            if (split.length > 9 && split[9].length > 0) {
                const sets = split[9].split("|");

                for (let i = 0; i < nodes; i++) {
                    if (i >= sets.length)
                        break;

                    const info = nodeBanksInfos[i];
                    this.readCustomSampleBanks(sets[i], info);
                }
            }

            let nodeSamples: HitSampleInfo[][] = [];

            for (let i = 0; i < nodes; i++)
                nodeSamples.push(this.convertSoundTypes(nodeSoundTypes[i], nodeBanksInfos[i]));

            const path = new SliderPath(this.convertPathString(split[5], vec), length);

            if (almostEquals(path.distance, 0)) {
                repeatCount = 0;
                nodeSamples = [nodeSamples[0], nodeSamples.at(-1)!];
            }

            const slider = new ConvertSlider();
            slider.position = vec;
            slider.newCombo = this._firstObject || this._lastObject instanceof ConvertSpinner || combo;
            slider.comboOffset = combo ? comboOffset : 0;
            slider.path = path;
            slider.nodeSamples = nodeSamples;
            slider.repeatCount = repeatCount;

            this._lastObject = slider;
            hitObject = slider;
        } else if (hasFlag(type, LegacyHitObjectType.Spinner)) {
            const duration = Math.max(0, parseNumber(split[5]) + offset - startTime);

            const spinner = new ConvertSpinner();
            spinner.position = new Vector2(512, 384).divide(2);
            spinner.duration = duration;
            spinner.newCombo = combo;

            this._lastObject = spinner;
            hitObject = spinner;

            if (split.length > 6)
                this.readCustomSampleBanks(split[6], bankInfo);
        } else if (hasFlag(type, LegacyHitObjectType.Hold)) {
            let endTime = Math.max(startTime, parseNumber(split[2]));

            if (split.length > 5 && split[5] !== "") {
                const ss = split[5].split(":");
                endTime = Math.max(startTime, parseNumber(ss[0]));
                this.readCustomSampleBanks(ss.slice(1).join(":"), bankInfo);
            }

            const hold = new ConvertHold();
            hold.position = vec;
            hold.duration = endTime + offset - startTime;

            this._lastObject = hold;
            hitObject = hold;
        }

        if (hitObject === undefined)
            throw new Error(`Unknown hit object type: ${type}`);

        hitObject.startTime = startTime;
        hitObject.legacyType = type;

        if (hitObject.samples.length === 0)
            hitObject.samples = this.convertSoundTypes(soundType, bankInfo);

        this._firstObject = false;

        hitObject.applyDefaults(this._beatmap.controlPoints, this._beatmap.difficulty);
        this._beatmap.hitObjects.push(hitObject);
    }

    /** Clamps parsed difficulty values to valid osu! bounds, using `1`–{@link max_mania_key_count} for osu!mania `CircleSize`. */
    private applyDifficultyRestrictions(difficulty: BeatmapDifficulty, beatmap: Beatmap): void {
        difficulty.drainRate = clamp(difficulty.drainRate, 0, 10);

        difficulty.circleSize = beatmap.beatmapInfo.ruleset.ID !== 3
            ? clamp(difficulty.circleSize, 0, 10)
            : clamp(difficulty.circleSize, 1, this.max_mania_key_count);

        difficulty.overallDifficulty = clamp(difficulty.overallDifficulty, 0, 10);
        difficulty.approachRate = clamp(difficulty.approachRate, 0, 10);
        difficulty.sliderMultiplier = clamp(difficulty.sliderMultiplier, 0.4, 3.6);
        difficulty.sliderTickRate = clamp(difficulty.sliderTickRate, 0.5, 8);
    }

    /** Forces a new combo on the first convertible hit object following each break period. */
    private postProcessBreaks(beatmap: Beatmap): void {
        let currentBreak = 0;
        let forceNewCombo = false;

        for (const hitObject of beatmap.hitObjects.filter(h => h instanceof ConvertHitObject)) {
            while (currentBreak < beatmap.breaks.length && beatmap.breaks[currentBreak].endTime < hitObject.startTime) {
                forceNewCombo = true;
                currentBreak++;
            }

            hitObject.newCombo ||= forceNewCombo;
            forceNewCombo = false;
        }
    }

    /** Copies active slider velocity and tick-generation settings from difficulty control points onto `hitObject` and invokes `applyDefaults`. */
    private applyDefaults(hitObject: HitObject): void {
        const difficultyPoint = this._beatmap.controlPoints instanceof LegacyControlPointInfo
            ? this._beatmap.controlPoints.difficultyPointAt(hitObject.startTime)
            : DifficultyControlPoint.default;

        if (isHasGenerateTicks(hitObject))
            hitObject.generateTicks = difficultyPoint.generateTicks;

        if (isHasSliderVelocity(hitObject))
            hitObject.sliderVelocityMultiplier = difficultyPoint.sliderVelocity;

        hitObject.applyDefaults(this._beatmap.controlPoints, this._beatmap.difficulty);
    }

    /** Resolves active sample control points (with {@link control_point_leniency}) onto a hit object's samples and any repeat-node samples. */
    private applySamples(hitObject: HitObject): void {
        const legacyCP = this._beatmap.controlPoints instanceof LegacyControlPointInfo
            ? this._beatmap.controlPoints
            : undefined;

        if (isHasRepeats(hitObject)) {
            const samplePoint = legacyCP?.samplePointAt(
                hitObject.startTime + BeatmapDecoder.control_point_leniency + 1
            ) ?? SampleControlPoint.default;

            hitObject.samples = hitObject.samples.map(s => samplePoint.applyTo(s));

            for (let i = 0; i < hitObject.nodeSamples.length; i++) {
                const time = hitObject.startTime + i * hitObject.duration
                    / spanCount(hitObject) + BeatmapDecoder.control_point_leniency;

                const nodeSamplePoint = legacyCP?.samplePointAt(time) ?? SampleControlPoint.default;

                hitObject.nodeSamples[i] = hitObject.nodeSamples[i].map(s => nodeSamplePoint.applyTo(s));
            }
        } else {
            const samplePoint = legacyCP?.samplePointAt(
                hitObject.getEndTime() + BeatmapDecoder.control_point_leniency
            ) ?? SampleControlPoint.default;

            hitObject.samples = hitObject.samples.map(s => samplePoint.applyTo(s));
        }
    }

    /**
     * Commits buffered control points for the pending timestamp in reverse order, retaining only
     * the last point of each runtime class to match osu! stable's duplicate-timestamp precedence.
     */
    private flushPendingPoints(): void {
        for (let i = this._pendingControlPoints.length - 1; i >= 0; i--) {
            const point = this._pendingControlPoints[i];
            const type = point.constructor as ControlPointConstructor;

            if (this._pendingControlPointTypes.has(type))
                continue;

            this._pendingControlPointTypes.add(type);
            this._beatmap.controlPoints.add(this._pendingControlPointsTime, this._pendingControlPoints[i]);

        }

        this._pendingControlPoints.length = 0;
        this._pendingControlPointTypes.clear();
    }

    /**
     * Buffers a control point at `time`, flushing the prior timestamp group when `time` changes
     * and placing timing-change points ahead of inherited points at the same timestamp.
     */
    private addControlPoint(time: number, point: ControlPoint, timingChange: boolean): void {
        if (time !== this._pendingControlPointsTime)
            this.flushPendingPoints();

        if (timingChange)
            this._pendingControlPoints.splice(0, 0, point);
        else
            this._pendingControlPoints.push(point);

        this._pendingControlPointsTime = time;
    }

    /** Returns the active legacy timing offset in milliseconds (`0` for format version `>= 5` or when {@link applyOffsets} is `false`). */
    private getOffsetTime(): number
    /** Applies the active legacy timing offset to `time` in milliseconds. */
    private getOffsetTime(time: number): number;
    private getOffsetTime(time?: number): number {
        if (time !== undefined)
            return time + (this.applyOffsets ? this._offset : 0);

        return this.applyOffsets ? this._offset : 0;
    }

    /** Parses a colon-separated `normalSet:additionSet[:index:volume:filename]` hit-sample field into `bankInfo`. */
    private readCustomSampleBanks(line: string, bankInfo: SampleBankInfo, banksOnly: boolean = false): void {
        if (line === "")
            return;

        const split = line.split(":");

        let bank = tryParseEnum(LegacySampleBank, parseInt32(split[0]));
        if (bank === undefined)
            bank = LegacySampleBank.Normal;

        if (split.length < 2)
            throw new Error(`Invalid sample bank format: ${line}`);

        let addBank = tryParseEnum(LegacySampleBank, parseInt32(split[1]));
        if (addBank === undefined)
            addBank = LegacySampleBank.Normal;

        let bankInString: string | undefined = LegacySampleBank[bank].toLowerCase();
        let addBankInString: string | undefined = LegacySampleBank[addBank].toLowerCase();

        if (bankInString === "none")
            bankInString = undefined;

        if (addBankInString === "none") {
            bankInfo.editorAutoBank = true;
            addBankInString = undefined;
        } else
            bankInfo.editorAutoBank = false;

        bankInfo.bankForNormal = bankInString;
        bankInfo.bankForAdditions = addBankInString === "" || addBankInString === undefined
            ? bankInString
            : addBankInString;

        if (banksOnly)
            return;

        if (split.length > 2)
            bankInfo.customSampleBank = parseInt32(split[2]);

        if (split.length > 3)
            bankInfo.volume = Math.max(0, parseInt32(split[3]));

        if (split.length > 4)
            bankInfo.filename = split[4];
        else
            bankInfo.filename = undefined;
    }

    /** Translates a `.osu` slider curve prefix (`B`, `B<degree>`, `L`, `P`, or `C`) into a {@link PathType}. */
    private convertPathType(input: string): PathType {
        switch (input[0]) {
            case "B": {
                const degree = input.length > 1 ? tryParseInt(input.slice(1)) : undefined;

                if (degree !== undefined && degree > 0)
                    return PathType.bSpline(degree);

                return PathType.bezier;
            }

            case "L":
                return PathType.linear;

            case "P":
                return PathType.perfect_curve;

            default:
                return PathType.catmull;
        }
    }

    /** Parses a pipe-delimited slider path string into relative {@link PathControlPoint} segments originating at `offset`. */
    private convertPathString(pointString: string, offset: Vector2): PathControlPoint[] {
        const split = pointString.split("|");

        const points: Vector2[] = [];
        const segments: { type: PathType, startIndex: number }[] = [];

        for (const s of split) {
            if (/^[A-Za-z]/.test(s)) {
                segments.push({type: this.convertPathType(s), startIndex: points.length});

                if (points.length === 0)
                    points.push(Vector2.zero);
            } else
                points.push(this.readPoint(s, offset));
        }

        const controlPoints: PathControlPoint[][] = [];

        for (let i = 0; i < segments.length; i++) {
            const {type, startIndex} = segments[i];

            if (i < segments.length - 1) {
                const endIndex = segments[i + 1].startIndex;
                controlPoints.push(...this.convertPoints(type, points.slice(startIndex, endIndex), points[endIndex]));
            } else
                controlPoints.push(...this.convertPoints(type, points.slice(startIndex), undefined));
        }

        return controlPoints.flat();
    }

    /** Parses an `x:y` slider control point relative to `startVec`, truncating coordinates to integers for pre-lazer format versions. */
    private readPoint(value: string, startVec: Vector2): Vector2 {
        const vertexSplit = value.split(":");
        const x = parseFloat32(vertexSplit[0], MAX_COORDINATE_VALUE);
        const y = parseFloat32(vertexSplit[1], MAX_COORDINATE_VALUE);

        let vec = this.formatVersion >= BeatmapEncoder.FIRST_LAZER_VERSION ? new Vector2(x, y) : new Vector2(toInt(x), toInt(y));
        vec = vec.subtract(startVec);

        return vec;
    }

    /**
     * Builds path control points for a curve segment, downgrading invalid or collinear perfect curves
     * to Bezier or linear and splitting segments at consecutive repeated anchor vertices.
     */
    private convertPoints(type: PathType, points: Vector2[], endPoint?: Vector2): PathControlPoint[][] {
        const list: PathControlPoint[][] = [];
        const vertices = new Array<PathControlPoint>(points.length);

        for (let i = 0; i < points.length; i++)
            vertices[i] = new PathControlPoint(points[i]);

        if (type.equals(PathType.perfect_curve)) {
            const endPointLength = endPoint === undefined ? 0 : 1;

            if (this.formatVersion < BeatmapEncoder.FIRST_LAZER_VERSION) {
                if (vertices.length + endPointLength !== 3)
                    type = PathType.bezier;
                else if (this.isLinear(points[0], points[1], endPoint ?? points[2]))
                    type = PathType.linear;
            } else if (vertices.length + endPointLength > 3)
                type = PathType.bezier;
        }

        vertices[0].type = type;

        let startIndex = 0;
        let endIndex = 0;

        while (++endIndex < vertices.length) {
            if (!vertices[endIndex].position.equals(vertices[endIndex - 1].position))
                continue;

            if (
                type.equals(PathType.catmull)
                && endIndex > 1
                && this.formatVersion < BeatmapEncoder.FIRST_LAZER_VERSION
            )
                continue;

            if (endIndex === vertices.length - 1)
                continue;

            vertices[endIndex - 1].type = type;
            list.push(vertices.slice(startIndex, endIndex));
            startIndex = endIndex + 1;
        }

        if (startIndex < endIndex)
            list.push(vertices.slice(startIndex, endIndex));

        return list;
    }

    /** Checks whether three points are collinear using 32-bit float cross-product arithmetic to match osu! stable's perfect-curve check. */
    private isLinear(p0: Vector2, p1: Vector2, p2: Vector2): boolean {
        return almostEqualsF32(0, toF32(
            toF32(toF32(p1.y - p0.y) * toF32(p2.x - p0.x)) -
            toF32(toF32(p1.x - p0.x) * toF32(p2.y - p0.y))
        ));
    }

    /** Expands a legacy hit-sound bitmask and {@link SampleBankInfo} into the corresponding {@link HitSampleInfo} list. */
    private convertSoundTypes(type: LegacyHitSoundType, bankInfo: SampleBankInfo): HitSampleInfo[] {
        const soundTypes: HitSampleInfo[] = [];

        if (bankInfo.filename === undefined || bankInfo.filename === "") {
            soundTypes.push(new LegacyHitSampleInfo(
                HitSampleInfo.hit_normal,
                bankInfo.bankForNormal,
                bankInfo.volume,
                true,
                bankInfo.customSampleBank,
                type !== LegacyHitSoundType.None && !hasFlag(type, LegacyHitSoundType.Normal)
            ));
        } else
            soundTypes.push(new FileHitSampleInfo(bankInfo.filename, bankInfo.volume));

        if (hasFlag(type, LegacyHitSoundType.Finish))
            soundTypes.push(new LegacyHitSampleInfo(
                HitSampleInfo.hit_finish,
                bankInfo.bankForAdditions,
                bankInfo.volume,
                bankInfo.editorAutoBank,
                bankInfo.customSampleBank
            ));

        if (hasFlag(type, LegacyHitSoundType.Whistle))
            soundTypes.push(new LegacyHitSampleInfo(
                HitSampleInfo.hit_whistle,
                bankInfo.bankForAdditions,
                bankInfo.volume,
                bankInfo.editorAutoBank,
                bankInfo.customSampleBank
            ));

        if (hasFlag(type, LegacyHitSoundType.Clap))
            soundTypes.push(new LegacyHitSampleInfo(
                HitSampleInfo.hit_clap,
                bankInfo.bankForAdditions,
                bankInfo.volume,
                bankInfo.editorAutoBank,
                bankInfo.customSampleBank
            ));

        return soundTypes;
    }
}

/** RGBA color with channel components normalized to `[0, 1]` using 32-bit float arithmetic. */
export class Color4 {
    /** Red channel normalized to `[0, 1]`. */
    public r: number;
    /** Green channel normalized to `[0, 1]`. */
    public g: number;
    /** Blue channel normalized to `[0, 1]`. */
    public b: number;
    /** Alpha channel normalized to `[0, 1]`. */
    public a: number;

    /**
     * Creates a normalized color from 8-bit channel values (`0`–`255`), dividing each `float32`-narrowed channel by `255`.
     *
     * @param r - Red component (`0`–`255`).
     * @param g - Green component (`0`–`255`).
     * @param b - Blue component (`0`–`255`).
     * @param a - Alpha component (`0`–`255`).
     */
    constructor(r: number, g: number, b: number, a: number) {
        this.r = toF32(r) / toF32(255);
        this.g = toF32(g) / toF32(255);
        this.b = toF32(b) / toF32(255);
        this.a = toF32(a) / toF32(255);
    }
}

class KeyValue<K, V> {
    constructor(
        public readonly key: K,
        public readonly value: V
    ) {
    }
}

class SampleBankInfo {
    public filename?: string;
    public bankForNormal?: string;
    public bankForAdditions?: string;
    public volume: number = 0;
    public customSampleBank: number = 0;
    public editorAutoBank: boolean = true;

    public clone(): SampleBankInfo {
        const cloned = new SampleBankInfo();
        cloned.filename = this.filename;
        cloned.bankForNormal = this.bankForNormal;
        cloned.bankForAdditions = this.bankForAdditions;
        cloned.volume = this.volume;
        cloned.customSampleBank = this.customSampleBank;
        cloned.editorAutoBank = this.editorAutoBank;

        return cloned;
    }
}