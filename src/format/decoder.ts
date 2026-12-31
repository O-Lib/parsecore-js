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

import {bakeCurve} from "../core/curve/slider-curve";
import {approxEqual, approxEqualF32, clamp} from "../core/math";
import {generateTicksAt, sliderVelocityAt} from "../core/search";
import {
    type AudioSample,
    type BeatmapData,
    type BreakSpan,
    type ColorRGBA,
    CountdownMode,
    type CurveAnchor, CurveType,
    type GameMode, ID_TO_MODE, type MapObject,
    type ParseDetail, type SampleZone, SoundFlag, type TimingTable
} from "../core/types";
import {
    cleanAssetPath, MAX_COORDINATE_VALUE, parseColorRgba,
    parseCountdownMode,
    parseSampleBankId,
    readFloat32, readFloat64,
    readInt32, sampleBankIdToName,
    stripInLineComment,
    tryReadInt32
} from "./parse-helpers";

// Format version constants matching osu! C# LegacyBeatmapDecoder.
const LATEST_LEGACY_VERSION = 14;
const FIRST_LAZER_VERSION = 128;
// Beatmaps prior to v5 have a +24 ms legacy timing shift applied to all timestamps.
const EARLY_VERSION_OFFSET = 24;
const MAX_MANIA_KEYS = 18;
const MAX_COMBO_COLOURS = 8;

const Section = {
    None: "",
    General: "General",
    Editor: "Editor",
    Metadata: "Metadata",
    Difficulty: "Difficulty",
    Events: "Events",
    TimingPoints: "TimingPoints",
    Colours: "Colours",
    HitObjects: "HitObjects"
} as const;

const VIDEO_EXTENSIONS = [".mp4", ".mov", ".avi", ".flv", ".mpg", ".wmv", ".m4v"];

/** Options controlling `.osu` beatmap decoding in {@link parseBeatmap}. */
export interface ParseOptions {
    /** Detail level: `"fast"` skips metadata/editor/colours/samples; `"full"` parses every section. Defaults to `"fast"`. */
    readonly detail?: ParseDetail;
    /** Whether to apply the +24 ms legacy timing offset for format versions `< 5`. Defaults to `true`. */
    readonly applyOffsets?: boolean;
}

interface PendingBeat {
    time: number;
    beatLength: number;
    meter: number;
    omitFirstBarLine: number;
}

interface PendingVelocity {
    time: number;
    multiplier: number;
    generateTicks: number;
}

interface PendingEffect {
    time: number;
    kiai: number;
    scrollSpeed: number;
}

interface SampleBankDraft {
    filename?: string;
    normalBank?: string;
    additionBank?: string;
    volume: number;
    customBank: number;
}

interface MutableObject {
    kind: "circle" | "slider" | "spinner" | "hold";
    startTime: number;
    x: number;
    y: number;
    newCombo: boolean;
    comboOffset: number;
    soundFlags: number;
    sliderVelocity: number;
    generateTicks: boolean;
    endTime?: number;
    repeats?: number;
    expectedDistance?: number;
    anchors?: CurveAnchor[];
    nodeSoundFlags?: number[];
    samples?: AudioSample[];
    nodeSamples?: AudioSample[][];
}

/**
 * Parses a `.osu` beatmap string or UTF-8 byte buffer into a normalized `BeatmapData` structure,
 * matching osu! C# `LegacyBeatmapDecoder` behavior across legacy (`<= v14`) and lazer (`>= v128`) formats.
 *
 * In `"fast"` detail mode, non-gameplay sections (`[Editor]`, `[Metadata]`, `[Colours]`, event backgrounds,
 * timing sample zones, and hit-object audio samples) are skipped for maximum throughput.
 *
 * @param input - Raw `.osu` text or UTF-8 bytes.
 * @param options - Optional decoding detail level and legacy offset toggle.
 * @returns Parsed `BeatmapData` with sorted timing tables, breaks, and hit objects.
 */
export function parseBeatmap(input: string | Uint8Array, options?: ParseOptions): BeatmapData {
    const detail: ParseDetail = options?.detail ?? "fast";
    const isFull = detail === "full";
    const applyOffsets = options?.applyOffsets ?? true;

    let text = typeof input === "string" ? input : new TextDecoder("utf-8").decode(input);
    // Strip UTF-8 BOM (0xFEFF) if present at the start of the file.
    if (text.charCodeAt(0) === 0xfeff)
        text = text.slice(1);

    const formatVersion = detectFormatVersion(text);
    const timeOffset = applyOffsets && formatVersion < 5 ? EARLY_VERSION_OFFSET : 0;

    let mode: GameMode = "osu";
    let modeId = 0;
    let stackLeniency = Math.fround(0.7);
    let specialStyle = false;

    let hp = Math.fround(5);
    let cs = Math.fround(5);
    let od = Math.fround(5);
    let ar = Math.fround(5);
    let hasAr = false;
    let sliderMultiplier = 1.4;
    let sliderTickRate = 1;

    let audioLeadIn = 0;
    let letterboxInBreaks = false;
    let widescreenStoryboard = false;
    let epilepsyWarning = false;
    let samplesMatchPlaybackRate = false;
    let countdown: CountdownMode = CountdownMode.None;
    let countdownOffset = 0;
    let defaultSampleBank = 1;
    let defaultSampleVolume = 100;

    let title = "Unknown";
    let titleUnicode = "";
    let artist = "Unknown";
    let artistUnicode = "";
    let creator = "Unknown Creator";
    let version = "Normal";
    let source = "";
    let tags = "";
    let beatmapId = 0;
    let beatmapSetId = 0;
    let audioFile = "";
    let backgroundFile = "";
    let previewTime = -1;

    let bookmarks: number[] = [];
    let distanceSpacing = 1;
    let beatDivisor = 4;
    let gridSize = 0;
    let timelineZoom = 1;
    let sliderVelocityPresets: number[] = [0.75, 1, 1.5];

    const comboColours: ColorRGBA[] = [];
    const customColours: Record<string, ColorRGBA> = Object.create(null);

    const breaks: BreakSpan[] = [];
    const rawObjects: MutableObject[] = [];

    const beats: PendingBeat[] = [];
    const velocities: PendingVelocity[] = [];
    const effects: PendingEffect[] = [];
    const sampleZones: SampleZone[] = [];

    // Coalesce consecutive [TimingPoints] lines that share the exact same timestamp, matching osu! C#
    // pending control-point semantics (red lines establish beat timing while green lines override SV/effects/samples).
    let pendingTime = Number.NaN;
    let pendingBeat: PendingBeat | undefined;
    let pendingVelocity: PendingVelocity | undefined;
    let pendingEffect: PendingEffect | undefined;
    let pendingSample: SampleZone | undefined;

    /** Commits any coalesced control points accumulated at `pendingTime` into their respective tables. */
    function flushPending(): void {
        if (pendingBeat !== undefined) {
            beats.push(pendingBeat);
            pendingBeat = undefined;
        }

        if (pendingVelocity !== undefined) {
            velocities.push(pendingVelocity);
            pendingVelocity = undefined;
        }

        if (pendingEffect !== undefined) {
            effects.push(pendingEffect);
            pendingEffect = undefined;
        }

        if (pendingSample !== undefined) {
            sampleZones.push(pendingSample);
            pendingSample = undefined;
        }
    }

    let firstObject = true;
    let lastWasSpinner = false;
    let section: string = Section.General;

    // --- Main line-by-line section parser ---
    const len = text.length;
    let pos = 0;

    while (pos < len) {
        let lineEnd = text.indexOf("\n", pos);
        if (lineEnd === -1)
            lineEnd = len;

        // Trim trailing CR (13) and leading ASCII whitespace without allocating intermediate substrings.
        let trimmedEnd = lineEnd;
        if (trimmedEnd > pos && text.charCodeAt(trimmedEnd - 1) === 13)
            trimmedEnd--;

        let lineStart = pos;
        while (lineStart < trimmedEnd && text.charCodeAt(lineStart) <= 32) {
            lineStart++;
        }

        pos = lineEnd + 1;
        if (lineStart >= trimmedEnd)
            continue;

        // Skip full-line '//' (47, 47) comments.
        if (
            lineStart + 1 < trimmedEnd &&
            text.charCodeAt(lineStart) === 47 &&
            text.charCodeAt(lineStart + 1) === 47
        )
            continue;

        let line = text.slice(lineStart, trimmedEnd);
        // Preserve '//' sequences inside [Metadata] values (e.g. song titles or URLs).
        if (section !== Section.Metadata)
            line = stripInLineComment(line);

        line = line.trimEnd();
        if (line.length === 0)
            continue;

        // Detect '[SectionName]' header (ASCII '[' = 91, ']' = 93).
        if (line.charCodeAt(0) === 91 && line.charCodeAt(line.length - 1) === 93) {
            section = line.slice(1, -1);
            continue;
        }

        try {
            // noinspection JSUnreachableSwitchBranches
            switch (section) {
                case Section.General: {
                    const {key, value} = getKeyAndValue(line);

                    switch (key) {
                        case "AudioFilename":
                            if (isFull)
                                audioFile = value.replaceAll("\\", "/");
                            break;

                        case "AudioLeadIn":
                            if (isFull)
                                audioLeadIn = readInt32(value);
                            break;

                        case "PreviewTime":
                            if (isFull) {
                                const t = readInt32(value);
                                previewTime = t === -1 ? -1 : t + timeOffset;
                            }
                            break;

                        case "Countdown":
                            if (isFull)
                                countdown = parseCountdownMode(value);
                            break;

                        case "SampleSet":
                            if (isFull)
                                defaultSampleBank = parseSampleBankId(value);
                            break;

                        case "SampleVolume":
                            if (isFull)
                                defaultSampleVolume = readInt32(value);
                            break;

                        case "StackLeniency":
                            stackLeniency = readFloat32(value);
                            break;

                        case "Mode": {
                            const id = readInt32(value);
                            if (id < 0 || id > 3)
                                break;

                            modeId = id;
                            mode = ID_TO_MODE[id];
                            break;
                        }

                        case "LetterboxInBreaks":
                            if (isFull)
                                letterboxInBreaks = readInt32(value) === 1;
                            break;

                        case "WidescreenStoryboard":
                            if (isFull)
                                widescreenStoryboard = readInt32(value) === 1;
                            break;

                        case "EpilepsyWarning":
                            if (isFull)
                                epilepsyWarning = readInt32(value) === 1;
                            break;

                        case "SamplesMatchPlaybackRate":
                            if (isFull)
                                samplesMatchPlaybackRate = readInt32(value) === 1;
                            break;

                        case "SpecialStyle":
                            specialStyle = readInt32(value) === 1;
                            break;

                        case "CountdownOffset":
                            if (isFull)
                                countdownOffset = readInt32(value);
                            break;
                    }

                    break;
                }

                case Section.Editor: {
                    // Editor preferences are only required in "full" detail mode.
                    if (!isFull)
                        break;

                    const {key, value} = getKeyAndValue(line);

                    switch (key) {
                        case "Bookmarks": {
                            bookmarks = [];
                            const parts = value.split(",");

                            for (let i = 0; i < parts.length; i++) {
                                const n = tryReadInt32(parts[i]);
                                if (n !== undefined)
                                    bookmarks.push(n);
                            }
                            break;
                        }

                        case "DistanceSpacing":
                            distanceSpacing = Math.max(0, readFloat64(value));
                            break;

                        case "BeatDivisor":
                            beatDivisor = clamp(readInt32(value), 1, 64);
                            break;

                        case "GridSize":
                            gridSize = readInt32(value);
                            break;

                        case "TimelineZoom":
                            timelineZoom = Math.max(0, readFloat64(value));
                            break;

                        case "VelocityPresets": {
                            sliderVelocityPresets = [];
                            const parts = value.split(",");

                            for (let i = 0; i < parts.length; i++) {
                                try {
                                    const n = readFloat64(parts[i]);
                                    if (Number.isFinite(n))
                                        sliderVelocityPresets.push(n);
                                } catch {
                                }
                            }

                            break;
                        }
                    }

                    break;
                }

                case Section.Metadata: {
                    // Song/beatmap metadata is skipped in "fast" detail mode.
                    if (!isFull)
                        break;

                    const {key, value} = getKeyAndValue(line);

                    switch (key) {
                        case "Title":
                            title = value;
                            break;

                        case "TitleUnicode":
                            titleUnicode = value;
                            break;

                        case "Artist":
                            artist = value;
                            break;

                        case "ArtistUnicode":
                            artistUnicode = value;
                            break;

                        case "Creator":
                            creator = value;
                            break;

                        case "Version":
                            version = value;
                            break;

                        case "Source":
                            source = value;
                            break;

                        case "Tags":
                            tags = value;
                            break;

                        case "BeatmapID":
                            beatmapId = readInt32(value);
                            break;

                        case "BeatmapSetID":
                            beatmapSetId = readInt32(value);
                            break;
                    }

                    break;
                }

                case Section.Difficulty: {
                    const {key, value} = getKeyAndValue(line);

                    switch (key) {
                        case "HPDrainRate":
                            hp = readFloat32(value);
                            break;

                        case "CircleSize":
                            cs = readFloat32(value);
                            break;

                        case "OverallDifficulty":
                            od = readFloat32(value);
                            // Legacy beatmaps (< v8) omit ApproachRate and implicitly use AR = OD.
                            if (!hasAr)
                                ar = od;
                            break;

                        case "ApproachRate":
                            ar = readFloat32(value);
                            hasAr = true;
                            break;

                        case "SliderMultiplier":
                            sliderMultiplier = readFloat64(value);
                            break;

                        case "SliderTickRate":
                            sliderTickRate = readFloat64(value);
                            break;
                    }

                    break;
                }

                case Section.Events: {
                    const c0 = line.indexOf(",");
                    if (c0 === -1)
                        break;

                    const eventType = line.slice(0, c0).trim();

                    if (eventType === "2" || eventType === "Break") {
                        const parts = line.split(",");
                        const start = readFloat64(parts[1]) + timeOffset;
                        const end = Math.max(start, readFloat64(parts[2]) + timeOffset);
                        breaks.push({startTime: start, endTime: end});
                    } else if (isFull) {
                        // In "full" mode, extract background filename from Background (0), non-video Event (1), or fallback Sprite (4).
                        if (eventType === "0") {
                            const parts = line.split(",");
                            backgroundFile = cleanAssetPath(parts[2]);
                        } else if (eventType === "1" || eventType === "Video") {
                            const parts = line.split(",");
                            const fname = cleanAssetPath(parts[2]);
                            const dot = fname.lastIndexOf(".");
                            const ext = dot > 0 ? fname.slice(dot).toLowerCase() : "";

                            if (!VIDEO_EXTENSIONS.includes(ext))
                                backgroundFile = fname;
                        } else if (eventType === "4" || eventType === "Sprite") {
                            if (backgroundFile === "") {
                                const parts = line.split(",");
                                backgroundFile = cleanAssetPath(parts[3]);
                            }
                        }
                    }

                    break;
                }

                case Section.TimingPoints: {
                    const parts = line.split(",");
                    const time = readFloat64(parts[0]) + timeOffset;
                    // Allow NaN beatLength: osu! uses NaN inherited lines to disable slider tick generation.
                    const beatLength = readFloat64(parts[1], undefined, true);
                    // Negative beatLength encodes an inherited SV multiplier as `-100 / sv`.
                    const speedMult = beatLength < 0 ? 100 / -beatLength : 1;

                    let meter = 4;
                    if (parts.length >= 3 && parts[2].length > 0 && parts[2].charCodeAt(0) !== 48)
                        meter = readInt32(parts[2]);

                    // Column 6 ('1' = ASCII 49) marks an uninherited (red) timing point; omitted in very old maps.
                    const timingChange = parts.length < 7 || parts[6].charCodeAt(0) === 49;

                    let kiai = 0;
                    let omitFirstBarLine = 0;
                    if (parts.length >= 8) {
                        const flags = readInt32(parts[7]);
                        kiai = (flags & 1) !== 0 ? 1 : 0;
                        omitFirstBarLine = (flags & 8) !== 0 ? 1 : 0;
                    }

                    if (time !== pendingTime) {
                        flushPending();
                        pendingTime = time;
                    }

                    if (timingChange) {
                        if (Number.isNaN(beatLength))
                            break;

                        // Keep the first uninherited timing point if multiple red lines share a timestamp.
                        pendingBeat ??= {
                            time,
                            // osu! keeps a beat between 6 and 60,000 ms, which also covers negative lengths.
                            beatLength: clamp(beatLength, 6, 60000),
                            meter,
                            omitFirstBarLine
                        };
                    }

                    // Inherited lines always override pending velocity/effect/sample at the same timestamp;
                    // uninherited lines only populate them when no inherited line has been seen yet.
                    if (!timingChange || pendingVelocity === undefined) {
                        pendingVelocity = {
                            time,
                            multiplier: clamp(speedMult, 0.1, 10),
                            generateTicks: Number.isNaN(beatLength) ? 0 : 1
                        };
                    }

                    if (!timingChange || pendingEffect === undefined) {
                        pendingEffect = {
                            time,
                            kiai,
                            // Taiko (1) and Mania (3) clamp scroll-speed multipliers to [0.01, 10].
                            scrollSpeed: modeId === 1 || modeId === 3 ? clamp(speedMult, 0.01, 10) : 1
                        };
                    }

                    if (isFull && (!timingChange || pendingSample === undefined)) {
                        const bankId = parts.length >= 4 ? readInt32(parts[3]) : defaultSampleBank;
                        const customBank = parts.length >= 5 ? readInt32(parts[4]) : 0;
                        const volume = parts.length >= 6 ? readInt32(parts[5]) : defaultSampleVolume;

                        pendingSample = {
                            time,
                            bank: sampleBankIdToName(bankId),
                            volume,
                            customBank
                        };
                    }

                    break;
                }

                case Section.Colours: {
                    if (!isFull)
                        break;

                    const {key, value} = getKeyAndValue(line);
                    const color = parseColorRgba(value, false);

                    const comboIndex = key.startsWith("Combo")
                        ? tryReadInt32(key.slice(5))
                        : undefined;

                    if (comboIndex !== undefined && comboIndex >= 1 && comboIndex <= MAX_COMBO_COLOURS)
                        comboColours.push(color);
                    else if (key !== "__proto__" && key !== "constructor" && key !== "prototype")
                        customColours[key] = color;

                    break;
                }

                case Section.HitObjects: {
                    const parts = line.split(",");
                    const rawX = clamp(readFloat32(parts[0], MAX_COORDINATE_VALUE), 0, 512);
                    const rawY = clamp(readFloat32(parts[1], MAX_COORDINATE_VALUE), 0, 512);

                    // Legacy formats (< v128) truncate playfield coordinates to integers; lazer retains float32.
                    const x = formatVersion >= FIRST_LAZER_VERSION ? rawX : rawX | 0;
                    const y = formatVersion >= FIRST_LAZER_VERSION ? rawY : rawY | 0;

                    const startTime = readFloat64(parts[2]) + timeOffset;
                    let rawType = readInt32(parts[3]);

                    // Unpack combo colour skip (bits 4..6) and new-combo flag (bit 2) before checking kind bits.
                    const comboOffset = (rawType & 0x70) >> 4;
                    rawType &= ~0x70;

                    const isComboFlag = (rawType & 4) !== 0;
                    rawType &= ~4;

                    const soundFlags = readInt32(parts[4]);

                    if ((rawType & 1) !== 0) {
                        // Hit circle (bit 0).
                        const obj: MutableObject = {
                            kind: "circle",
                            startTime,
                            x,
                            y,
                            newCombo: firstObject || lastWasSpinner || isComboFlag,
                            comboOffset: isComboFlag ? comboOffset : 0,
                            soundFlags,
                            sliderVelocity: 1,
                            generateTicks: true
                        };

                        if (isFull) {
                            const bank = createBankDraft();
                            if (parts.length > 5)
                                parseCustomBankField(parts[5], bank, false);

                            obj.samples = buildSamples(soundFlags, bank);
                        }

                        rawObjects.push(obj);
                        lastWasSpinner = false;
                        firstObject = false;
                    } else if ((rawType & 2) !== 0) {
                        // Slider (bit 1); reject absurd repeat counts (> 9000) to match osu! C# LegacyHitObjectParser.
                        let repeats = readInt32(parts[6]);
                        if (repeats > 9000)
                            break;

                        // .osu stores span count (1-based), whereas internal `repeats` counts reversals (0-based).
                        repeats = Math.max(0, repeats - 1);

                        let expectedDistance: number | undefined;
                        if (parts.length > 7) {
                            const d = Math.max(0, readFloat64(parts[7], MAX_COORDINATE_VALUE));
                            if (d !== 0)
                                expectedDistance = d;
                        }

                        const anchors = parseSliderAnchors(parts[5], x, y, formatVersion);

                        // Zero-length curves with no explicit pixel length cannot meaningfully repeat.
                        if (repeats > 0 && expectedDistance === undefined) {
                            const baked = bakeCurve(anchors, undefined, false);
                            if (approxEqual(baked.distance, 0))
                                repeats = 0;
                        }

                        const nodeCount = repeats + 2;
                        let nodeSoundFlags: number[] | undefined;

                        if (parts.length > 8 && parts[8].length > 0) {
                            nodeSoundFlags = new Array<number>(nodeCount).fill(soundFlags);
                            const adds = parts[8].split("|");
                            for (let i = 0; i < nodeCount && i < adds.length; i++)
                                nodeSoundFlags[i] = tryReadInt32(adds[i]) ?? 0;
                        }

                        const obj: MutableObject = {
                            kind: "slider",
                            startTime,
                            x,
                            y,
                            newCombo: firstObject || lastWasSpinner || isComboFlag,
                            comboOffset: isComboFlag ? comboOffset : 0,
                            soundFlags,
                            sliderVelocity: 1,
                            generateTicks: true,
                            repeats,
                            expectedDistance,
                            anchors,
                            nodeSoundFlags
                        };

                        if (isFull) {
                            const nodeSounds = nodeSoundFlags ?? new Array<number>(nodeCount).fill(soundFlags);

                            const baseBank = createBankDraft();
                            if (parts.length > 10)
                                parseCustomBankField(parts[10], baseBank, true);

                            const nodeBanks: SampleBankDraft[] = new Array(nodeCount);
                            for (let i = 0; i < nodeCount; i++)
                                nodeBanks[i] = {...baseBank};

                            if (parts.length > 9 && parts[9].length > 0) {
                                const sets = parts[9].split("|");
                                for (let i = 0; i < nodeCount && i < sets.length; i++)
                                    parseCustomBankField(sets[i], nodeBanks[i], false);
                            }

                            const nodeSamples: AudioSample[][] = new Array(nodeCount);
                            for (let i = 0; i < nodeCount; i++) {
                                nodeSamples[i] = buildSamples(nodeSounds[i], nodeBanks[i]);
                            }

                            obj.nodeSamples = nodeSamples;
                            obj.samples = buildSamples(soundFlags, baseBank);
                        }

                        rawObjects.push(obj);
                        lastWasSpinner = false;
                        firstObject = false;
                    } else if ((rawType & 8) !== 0) {
                        // Spinner (bit 3) is always centered at (256, 192) and forces a new combo on the next object.
                        const rawEnd = readFloat64(parts[5]) + timeOffset;
                        const endTime = startTime + Math.max(0, rawEnd - startTime);
                        const obj: MutableObject = {
                            kind: "spinner",
                            startTime,
                            x: 256,
                            y: 192,
                            newCombo: isComboFlag,
                            comboOffset: 0,
                            soundFlags,
                            sliderVelocity: 1,
                            generateTicks: true,
                            endTime
                        };

                        if (isFull) {
                            const bank = createBankDraft();
                            if (parts.length > 6)
                                parseCustomBankField(parts[6], bank, false);

                            obj.samples = buildSamples(soundFlags, bank);
                        }

                        rawObjects.push(obj);
                        lastWasSpinner = true;
                        firstObject = false;
                    } else if ((rawType & 128) !== 0) {
                        // Mania hold note (bit 7): field 5 encodes `endTime[:normalSet:additionSet:...]`.
                        let rawEnd = Math.max(startTime, readFloat64(parts[2]));
                        const bank = isFull ? createBankDraft() : undefined;

                        if (parts.length > 5 && parts[5].length > 0) {
                            const colon = parts[5].indexOf(":");
                            const endToken = colon === -1 ? parts[5] : parts[5].slice(0, colon);

                            rawEnd = Math.max(startTime, readFloat64(endToken));
                            if (bank !== undefined && colon !== -1)
                                parseCustomBankField(parts[5].slice(colon + 1), bank, false);
                        }

                        const endTime = rawEnd + timeOffset;
                        const obj: MutableObject = {
                            kind: "hold",
                            startTime,
                            x,
                            y,
                            newCombo: false,
                            comboOffset: 0,
                            soundFlags,
                            sliderVelocity: 1,
                            generateTicks: true,
                            endTime
                        };

                        if (bank !== undefined)
                            obj.samples = buildSamples(soundFlags, bank);

                        rawObjects.push(obj);
                        lastWasSpinner = false;
                        firstObject = false;
                    }

                    break;
                }
            }
        } catch {
        }
    }

    // --- Post-parse clamping, sorting, and object finalization ---
    flushPending();

    const difficulty = {
        hp: clamp(hp, 0, 10),
        // In osu!mania (mode 3), CircleSize encodes column/key count (1..18) instead of 0..10.
        cs: modeId !== 3 ? clamp(cs, 0, 10) : clamp(cs, 1, MAX_MANIA_KEYS),
        od: clamp(od, 0, 10),
        ar: clamp(ar, 0, 10),
        sliderMultiplier: clamp(sliderMultiplier, 0.4, 3.6),
        sliderTickRate: clamp(sliderTickRate, 0.5, 8)
    };

    const timing = buildTimingTable(beats, velocities, effects, isFull ? sampleZones : undefined);

    breaks.sort((a, b) => a.startTime - b.startTime);
    rawObjects.sort((a, b) => a.startTime - b.startTime);

    // The first hit object appearing after any break period always begins a new combo.
    let breakIndex = 0;
    let forceNewCombo = false;
    for (let i = 0; i < rawObjects.length; i++) {
        const obj = rawObjects[i];

        while (breakIndex < breaks.length && breaks[breakIndex].endTime < obj.startTime) {
            forceNewCombo = true;
            breakIndex++;
        }

        if (forceNewCombo) {
            obj.newCombo = true;
            forceNewCombo = false;
        }
    }

    // Resolve each object's active slider velocity and tick-generation flag from the sorted timing table.
    const objects: MapObject[] = new Array(rawObjects.length);
    for (let i = 0; i < rawObjects.length; i++) {
        const o = rawObjects[i];
        const sv = sliderVelocityAt(timing, o.startTime);
        const genTicks = generateTicksAt(timing, o.startTime);

        if (o.kind === "slider") {
            objects[i] = {
                kind: "slider",
                startTime: o.startTime,
                x: o.x,
                y: o.y,
                newCombo: o.newCombo,
                comboOffset: o.comboOffset,
                soundFlags: o.soundFlags,
                sliderVelocity: sv,
                generateTicks: genTicks,
                repeats: o.repeats ?? 0,
                expectedDistance: o.expectedDistance,
                anchors: o.anchors ?? [],
                nodeSoundFlags: o.nodeSoundFlags,
                samples: o.samples,
                nodeSamples: o.nodeSamples
            };
        } else if (o.kind === "spinner") {
            objects[i] = {
                kind: "spinner",
                startTime: o.startTime,
                x: o.x,
                y: o.y,
                newCombo: o.newCombo,
                comboOffset: o.comboOffset,
                soundFlags: o.soundFlags,
                sliderVelocity: sv,
                generateTicks: genTicks,
                endTime: o.endTime ?? o.startTime,
                samples: o.samples,
            };
        } else if (o.kind === "hold") {
            objects[i] = {
                kind: "hold",
                startTime: o.startTime,
                x: o.x,
                y: o.y,
                newCombo: o.newCombo,
                comboOffset: o.comboOffset,
                soundFlags: o.soundFlags,
                sliderVelocity: sv,
                generateTicks: genTicks,
                endTime: o.endTime ?? o.startTime,
                samples: o.samples,
            };
        } else {
            objects[i] = {
                kind: "circle",
                startTime: o.startTime,
                x: o.x,
                y: o.y,
                newCombo: o.newCombo,
                comboOffset: o.comboOffset,
                soundFlags: o.soundFlags,
                sliderVelocity: sv,
                generateTicks: genTicks,
                samples: o.samples,
            };
        }
    }

    if (!isFull) {
        return {
            detail: "fast",
            formatVersion,
            mode,
            stackLeniency,
            specialStyle,
            difficulty,
            timing,
            breaks,
            objects
        };
    }

    return {
        detail: "full",
        formatVersion,
        mode,
        stackLeniency,
        specialStyle,
        difficulty,
        timing,
        breaks,
        objects,
        playback: {
            audioLeadIn,
            letterboxInBreaks,
            widescreenStoryboard,
            epilepsyWarning,
            samplesMatchPlaybackRate,
            countdown,
            countdownOffset
        },
        metadata: {
            title,
            titleUnicode,
            artist,
            artistUnicode,
            creator,
            version,
            source,
            tags,
            beatmapId,
            beatmapSetId,
            audioFile,
            backgroundFile,
            previewTime
        },
        editor: {
            bookmarks,
            distanceSpacing,
            beatDivisor,
            gridSize,
            timelineZoom,
            sliderVelocityPresets
        },
        palette: {
            combo: comboColours,
            custom: customColours
        }
    };
}

/**
 * Scans header lines before the first `[Section]` for `osu file format v<N>`.
 * Falls back to `LATEST_LEGACY_VERSION` (14) if no header version is present.
 */
function detectFormatVersion(text: string): number {
    const prefix = "osu file format v";
    let pos = 0;
    const len = text.length;

    while (pos < len) {
        let end = text.indexOf("\n", pos);
        if (end === -1)
            end = len;

        const line = text.slice(pos, end).trim();
        pos = end + 1;

        if (line.startsWith(prefix)) {
            const parsed = tryReadInt32(line.slice(prefix.length));
            if (parsed !== undefined)
                return parsed;
        }
        if (line.startsWith("["))
            break;
    }

    return LATEST_LEGACY_VERSION;
}

/** Splits a `Key: Value` section line on the first colon and trims both sides. */
function getKeyAndValue(line: string): { key: string, value: string } {
    const colon = line.indexOf(":");
    if (colon === -1)
        throw new Error(`Unexpected error while find key and value. Line: ${line}`);

    return {
        key: line.slice(0, colon).trim(),
        value: line.slice(colon + 1).trim()
    };
}

/** Allocates a blank mutable sample-bank accumulator with zeroed volume and custom bank index. */
function createBankDraft(): SampleBankDraft {
    return {volume: 0, customBank: 0};
}

/**
 * Parses a colon-separated `.osu` hit-sample field (`normalSet:additionSet[:index:volume:filename]`)
 * into `bank`. When `banksOnly` is `true`, only the normal and addition sample sets are updated.
 */
function parseCustomBankField(raw: string, bank: SampleBankDraft, banksOnly: boolean): void {
    if (raw.length === 0)
        return;

    const parts = raw.split(":");
    if (parts.length < 2)
        throw new Error(`Invalid sample bank field: ${raw}`);

    const nId = tryReadInt32(parts[0]) ?? 1;
    const aId = tryReadInt32(parts[1]) ?? 1;

    const normalBank = nId === 0 ? undefined : sampleBankIdToName(nId);
    const addBank = aId === 0 ? undefined : sampleBankIdToName(aId);

    bank.normalBank = normalBank;
    bank.additionBank = addBank ?? normalBank;

    if (banksOnly)
        return;

    if (parts.length > 2)
        bank.customBank = readInt32(parts[2]);
    if (parts.length > 3)
        bank.volume = Math.max(0, readInt32(parts[3]));

    bank.filename = parts.length > 4 && parts[4].length > 0 ? parts[4] : undefined;
}

/**
 * Expands a `SoundFlag` bitmask and parsed `SampleBankDraft` into concrete `AudioSample` entries
 * (always including `hitnormal` plus any enabled finish/whistle/clap additions).
 */
function buildSamples(soundFlags: number, bank: SampleBankDraft): AudioSample[] {
    const out: AudioSample[] = [];
    const suffix = bank.customBank >= 2 ? String(bank.customBank) : undefined;
    const volume = bank.volume;

    if (bank.filename !== undefined)
        out.push({
            name: "hitnormal",
            bank: bank.normalBank ?? "normal",
            volume,
            filename: bank.filename
        });
    else
        out.push({
            name: "hitnormal",
            bank: bank.normalBank ?? "normal",
            suffix,
            volume
        });

    const addBank = bank.additionBank ?? "normal";
    if ((soundFlags & SoundFlag.Finish) !== 0)
        out.push({name: "hitfinish", bank: addBank, suffix, volume});
    if ((soundFlags & SoundFlag.Whistle) !== 0)
        out.push({name: "hitwhistle", bank: addBank, suffix, volume});
    if ((soundFlags & SoundFlag.Clap) !== 0)
        out.push({name: "hitclap", bank: addBank, suffix, volume});

    return out;
}

/**
 * Parses a slider's pipe-delimited curve string (e.g. `B|100:200|150:250`) into origin-relative
 * `CurveAnchor` points in float32 precision, applying osu! C# legacy/lazer curve downgrade and
 * duplicate-anchor (red anchor) splitting rules.
 *
 * @param raw - Pipe-delimited curve specification token from field 5 of a slider line.
 * @param originX - Slider head X position in osu!px.
 * @param originY - Slider head Y position in osu!px.
 * @param formatVersion - Beatmap `.osu` format version (`< 128` applies legacy integer truncation and PerfectCurve rules).
 * @returns Normalized relative `CurveAnchor` array.
 */
function parseSliderAnchors(raw: string, originX: number, originY: number, formatVersion: number): CurveAnchor[] {
    const tokens = raw.split("|");
    const px: number[] = [];
    const py: number[] = [];
    const segTypes: CurveType[] = [];
    const segDegrees: (number | undefined)[] = [];
    const segStarts: number[] = [];

    // Pass 1: tokenize curve-type markers (`B`, `B<n>`, `L`, `P`, `C`) and relative control points.
    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (token.length === 0)
            continue;

        const c0 = token.charCodeAt(0);

        if ((c0 >= 65 && c0 <= 90) || (c0 >= 97 && c0 <= 122)) {
            const parsed = decodeCurveToken(token);
            segTypes.push(parsed.curve);
            segDegrees.push(parsed.degree);
            segStarts.push(px.length);

            // Implicitly insert the slider head at relative (0, 0) before any subsequent anchor points.
            if (px.length === 0) {
                px.push(0);
                py.push(0);
            }
        } else {
            const colon = token.indexOf(":");
            if (colon === -1)
                throw new Error(`Invalid slider anchor: ${token}`);

            const rx = readFloat32(token.slice(0, colon), MAX_COORDINATE_VALUE);
            const ry = readFloat32(token.slice(colon + 1), MAX_COORDINATE_VALUE);
            const vx = formatVersion >= FIRST_LAZER_VERSION ? rx : rx | 0;
            const vy = formatVersion >= FIRST_LAZER_VERSION ? ry : ry | 0;

            px.push(Math.fround(vx - originX));
            py.push(Math.fround(vy - originY));
        }
    }

    // Pass 2: normalize each curve segment and split on consecutive duplicate (red) control points.
    const out: CurveAnchor[] = [];
    const isLegacy = formatVersion < FIRST_LAZER_VERSION;

    for (let s = 0; s < segTypes.length; s++) {
        const start = segStarts[s];
        const hasNext = s < segTypes.length - 1 && segStarts[s + 1] < px.length;
        const end = hasNext ? segStarts[s + 1] : px.length;

        const segLen = end - start;
        if (segLen === 0)
            continue;

        let curve = segTypes[s];
        let degree = segDegrees[s];

        // PerfectCurve fallback parity with osu! C# ConvertToLegacySliderPath / ConvertPath:
        // legacy requires exactly 3 non-collinear points (else BSpline or Linear); lazer downgrades > 3 to BSpline.
        if (curve === CurveType.PerfectCurve) {
            const endLen = hasNext ? 1 : 0;
            if (isLegacy) {
                if (segLen + endLen !== 3) {
                    curve = CurveType.BSpline;
                    degree = undefined;
                } else {
                    const x0 = px[start];
                    const y0 = py[start];
                    const x1 = px[start + 1];
                    const y1 = py[start + 1];
                    const x2 = hasNext ? px[end] : px[start + 2];
                    const y2 = hasNext ? py[end] : py[start + 2];
                    // Compute 2D cross product in float32 arithmetic to match C# Vector2 collinearity check.
                    const cross = Math.fround(
                        Math.fround(Math.fround(y1 - y0) * Math.fround(x2 - x0)) -
                        Math.fround(Math.fround(x1 - x0) * Math.fround(y2 - y0))
                    );

                    if (approxEqualF32(0, cross)) {
                        curve = CurveType.Linear;
                        degree = undefined;
                    }
                }
            } else if (segLen + endLen > 3) {
                curve = CurveType.BSpline;
                degree = undefined;
            }
        }

        // Consecutive identical points denote a legacy "red anchor" boundary splitting the segment in two.
        let subStart = 0;
        for (let i = 1; i < segLen; i++) {
            const currIndex = start + i;
            const prevIndex = currIndex - 1;

            if (px[currIndex] !== px[prevIndex] || py[currIndex] !== py[prevIndex])
                continue;
            // Legacy Catmull paths keep duplicate interior knots rather than splitting.
            if (curve === CurveType.Catmull && i > 1 && isLegacy)
                continue;
            if (i === segLen - 1)
                continue;

            emitAnchorRange(out, px, py, start + subStart, start + i, curve, degree, subStart === 0, true);
            subStart = i + 1;
        }

        if (subStart < segLen)
            emitAnchorRange(out, px, py, start + subStart, end, curve, degree, subStart === 0, false);
    }

    return out;
}

/** Decodes a `.osu` slider curve type prefix (`B`, `B<degree>`, `L`, `P`, or fallback `C` Catmull). */
function decodeCurveToken(token: string): { curve: CurveType, degree?: number } {
    switch (token.charCodeAt(0)) {
        case 66: {
            const deg = token.length > 1 ? tryReadInt32(token.slice(1)) : undefined;
            return deg !== undefined && deg > 0
                ? {curve: CurveType.BSpline, degree: deg}
                : {curve: CurveType.BSpline};
        }

        case 76:
            return {curve: CurveType.Linear};

        case 80:
            return {curve: CurveType.PerfectCurve};

        default:
            return {curve: CurveType.Catmull};
    }
}

/**
 * Appends relative anchor coordinates `[from, to)` to `out`, attaching `curve` (and optional `degree`)
 * to the boundary anchors indicated by `markFirstWithCurve` and `markLastWithCurve`.
 */
function emitAnchorRange(
    out: CurveAnchor[],
    px: number[],
    py: number[],
    from: number,
    to: number,
    curve: CurveType,
    degree: number | undefined,
    markFirstWithCurve: boolean,
    markLastWithCurve: boolean
): void {
    for (let i = from; i < to; i++) {
        const isFirst = markFirstWithCurve && i === from;
        const isLast = markLastWithCurve && i === to - 1;

        if (isFirst || isLast)
            out.push(
                degree !== undefined
                    ? {x: px[i], y: py[i], curve, degree}
                    : {x: px[i], y: py[i], curve}
            );
        else
            out.push({x: px[i], y: py[i]});
    }
}

/**
 * Sorts accumulated timing, velocity, effect, and sample control points chronologically and
 * packs them into a cache-friendly struct-of-arrays (`Float64Array`/`Int32Array`/`Uint8Array`) `TimingTable`.
 */
function buildTimingTable(
    beats: PendingBeat[],
    velocities: PendingVelocity[],
    effects: PendingEffect[],
    sampleZones: SampleZone[] | undefined
): TimingTable {
    beats.sort((a, b) => a.time - b.time);
    velocities.sort((a, b) => a.time - b.time);
    effects.sort((a, b) => a.time - b.time);

    const bLen = beats.length;
    const beatTimes = new Float64Array(bLen);
    const beatLengths = new Float64Array(bLen);
    const meters = new Int32Array(bLen);
    const omitFirstBarLines = new Uint8Array(bLen);

    for (let i = 0; i < bLen; i++) {
        beatTimes[i] = beats[i].time;
        beatLengths[i] = beats[i].beatLength;
        meters[i] = beats[i].meter;
        omitFirstBarLines[i] = beats[i].omitFirstBarLine;
    }

    const vLen = velocities.length;
    const velocityTimes = new Float64Array(vLen);
    const velocityMultipliers = new Float64Array(vLen);
    const generateTicks = new Uint8Array(vLen);

    for (let i = 0; i < vLen; i++) {
        velocityTimes[i] = velocities[i].time;
        velocityMultipliers[i] = velocities[i].multiplier;
        generateTicks[i] = velocities[i].generateTicks;
    }

    const eLen = effects.length;
    const effectTimes = new Float64Array(eLen);
    const kiaiFlags = new Uint8Array(eLen);
    const scrollSpeeds = new Float64Array(eLen);

    for (let i = 0; i < eLen; i++) {
        effectTimes[i] = effects[i].time;
        kiaiFlags[i] = effects[i].kiai;
        scrollSpeeds[i] = effects[i].scrollSpeed;
    }

    if (sampleZones !== undefined)
        sampleZones.sort((a, b) => a.time - b.time);

    return {
        beatTimes,
        beatLengths,
        meters,
        omitFirstBarLines,
        velocityTimes,
        velocityMultipliers,
        generateTicks,
        effectTimes,
        kiaiFlags,
        scrollSpeeds,
        sampleZones
    };
}
