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

import {getSliderCurve} from "../core/curve/slider-curve";
import {activeIndexAt, beatLengthAt, isKiaiAt, scrollSpeedAt, sliderVelocityAt} from "../core/search";
import {
    type AudioSample,
    type BeatmapData,
    type ColorRGBA,
    CountdownMode, CurveType,
    type MapObject,
    MODE_TO_ID,
    type SampleZone,
    type SliderObject, SoundFlag
} from "../core/types";

// Always emit osu!lazer format v128 to preserve float32 hit-object coordinates and B-spline degrees.
const ENCODE_FORMAT_VERSION = 128;
const MAX_COMBO_COLOURS = 8;

interface TimingSnapshot {
    sv: number;
    meter: number;
    bank: number;
    customBank: number;
    volume: number;
    effects: number;
}

/**
 * Serializes a `BeatmapData` object into `.osu` file format v128 with CRLF line endings,
 * mirroring osu! C# `LegacyBeatmapEncoder`.
 *
 * @param beatmap - Parsed or constructed beatmap data.
 * @returns Full `.osu` file text.
 */
export function encodeBeatmap(beatmap: BeatmapData): string {
    const modeId = MODE_TO_ID[beatmap.mode];
    const lines: string[] = [`osu file format v${ENCODE_FORMAT_VERSION}`];

    lines.push("");
    writeGeneral(lines, beatmap, modeId);

    lines.push("");
    writeEditor(lines, beatmap);

    lines.push("");
    writeMetadata(lines, beatmap);

    lines.push("");
    writeDifficulty(lines, beatmap);

    lines.push("");
    writeEvents(lines, beatmap);

    lines.push("");
    writeTimingPoints(lines, beatmap, modeId);

    lines.push("");
    writeColours(lines, beatmap);

    lines.push("");
    writeHitObjects(lines, beatmap, modeId);

    lines.push("");
    return lines.join("\r\n");
}

/** Emits the `[General]` section, stripping directory components from `AudioFilename`. */
function writeGeneral(lines: string[], bm: BeatmapData, modeId: number): void {
    const pb = bm.playback;
    const metadata = bm.metadata;
    const firstSample = bm.timing.sampleZones?.[0];
    const sampleBankName = bankNameToTitle(firstSample?.bank ?? "normal");

    lines.push("[General]");
    if (metadata && metadata.audioFile.length > 0) {
        const slash = Math.max(
            metadata.audioFile.lastIndexOf("/"),
            metadata.audioFile.lastIndexOf("\\")
        );

        lines.push(`AudioFilename: ${slash === -1 ? metadata.audioFile : metadata.audioFile.slice(slash + 1)}`);
    }

    lines.push(`AudioLeadIn: ${pb?.audioLeadIn ?? 0}`);
    lines.push(`PreviewTime: ${metadata?.previewTime ?? -1}`);
    lines.push(`Countdown: ${pb?.countdown ?? CountdownMode.None}`);
    lines.push(`SampleSet: ${sampleBankName}`);
    lines.push(`StackLeniency: ${formatF32(bm.stackLeniency)}`);
    lines.push(`Mode: ${modeId}`);
    lines.push(`LetterboxInBreaks: ${pb?.letterboxInBreaks ? "1" : "0"}`);

    if (pb?.epilepsyWarning)
        lines.push("EpilepsyWarning: 1");
    if (pb && pb.countdownOffset > 0)
        lines.push(`CountdownOffset: ${pb.countdownOffset}`);
    // SpecialStyle is only meaningful for osu!mania (mode 3).
    if (modeId === 3)
        lines.push(`SpecialStyle: ${bm.specialStyle ? "1" : "0"}`);

    lines.push(`WidescreenStoryboard: ${pb?.widescreenStoryboard ? "1" : "0"}`);

    if (pb?.samplesMatchPlaybackRate)
        lines.push("SamplesMatchPlaybackRate: 1");
}

/** Emits the `[Editor]` section using defaults when `"fast"` detail omitted editor metadata. */
function writeEditor(lines: string[], bm: BeatmapData): void {
    const ed = bm.editor;

    lines.push("[Editor]");
    if (ed && ed.bookmarks.length > 0)
        lines.push(`Bookmarks: ${ed.bookmarks.join(",")}`);

    lines.push(`DistanceSpacing: ${ed?.distanceSpacing ?? 1}`);
    lines.push(`BeatDivisor: ${ed?.beatDivisor ?? 4}`);
    lines.push(`GridSize: ${ed?.gridSize ?? 0}`);
    lines.push(`TimelineZoom: ${ed?.timelineZoom ?? 1}`);
    lines.push(`VelocityPresets: ${(ed?.sliderVelocityPresets ?? [0.75, 1, 1.5]).join(",")}`);
}

/** Emits the `[Metadata]` section, omitting optional fields that are empty or non-positive. */
function writeMetadata(lines: string[], bm: BeatmapData): void {
    const metadata = bm.metadata;

    lines.push("[Metadata]");
    lines.push(`Title: ${metadata?.title ?? "Unknown"}`);

    if (metadata && metadata.titleUnicode.length > 0)
        lines.push(`TitleUnicode: ${metadata.titleUnicode}`);

    lines.push(`Artist: ${metadata?.artist ?? "Unknown"}`);

    if (metadata && metadata.artistUnicode.length > 0)
        lines.push(`ArtistUnicode: ${metadata.artistUnicode}`);

    lines.push(`Creator: ${metadata?.creator ?? "Unknown Creator"}`);
    lines.push(`Version: ${metadata?.version ?? "Normal"}`);

    if (metadata && metadata.source.length > 0)
        lines.push(`Source: ${metadata.source}`);
    if (metadata && metadata.tags.length > 0)
        lines.push(`Tags: ${metadata.tags}`);
    if (metadata && metadata.beatmapId > 0)
        lines.push(`BeatmapID: ${metadata.beatmapId}`);
    if (metadata && metadata.beatmapSetId > 0)
        lines.push(`BeatmapSetID: ${metadata.beatmapSetId}`);
}

/** Emits the `[Difficulty]` section with float32 formatting for HP/CS/OD/AR. */
function writeDifficulty(lines: string[], bm: BeatmapData): void {
    const d = bm.difficulty;

    lines.push("[Difficulty]");
    lines.push(`HPDrainRate: ${formatF32(d.hp)}`);
    lines.push(`CircleSize: ${formatF32(d.cs)}`);
    lines.push(`OverallDifficulty: ${formatF32(d.od)}`);
    lines.push(`ApproachRate: ${formatF32(d.ar)}`);
    lines.push(`SliderMultiplier: ${d.sliderMultiplier}`);
    lines.push(`SliderTickRate: ${d.sliderTickRate}`);
}

/** Emits the `[Events]` section containing the optional background entry and break spans. */
function writeEvents(lines: string[], bm: BeatmapData): void {
    lines.push("[Events]");

    const bg = bm.metadata?.backgroundFile ?? "";
    if (bg.length > 0)
        lines.push(`0,0,"${bg}",0,0`);

    lines.push("// Break Periods");
    for (let i = 0; i < bm.breaks.length; i++) {
        const b = bm.breaks[i];
        lines.push(`2,${b.startTime},${b.endTime}`);
    }
}

/**
 * Emits the `[TimingPoints]` section by merging all unique control-point timestamps
 * and writing uninherited (red) and inherited (green) lines whenever the state snapshot changes.
 */
function writeTimingPoints(lines: string[], bm: BeatmapData, modeId: number): void {
    lines.push("[TimingPoints]");

    const timing = bm.timing;
    // Taiko (1) and Mania (3) encode scroll-speed changes into inherited SV lines.
    const scrollAsSv = modeId === 1 || modeId === 3;

    // Collect every distinct timestamp across all four control-point timelines.
    const timeSet = new Set<number>();
    for (let i = 0; i < timing.beatTimes.length; i++)
        timeSet.add(timing.beatTimes[i]);
    for (let i = 0; i < timing.velocityTimes.length; i++)
        timeSet.add(timing.velocityTimes[i]);
    for (let i = 0; i < timing.effectTimes.length; i++)
        timeSet.add(timing.effectTimes[i]);

    const samples = timing.sampleZones;
    if (samples)
        for (let i = 0; i < samples.length; i++)
            timeSet.add(samples[i].time);

    const timestamps = Array.from(timeSet).sort((a, b) => a - b);
    let last: TimingSnapshot = {
        sv: 0,
        meter: 0,
        bank: 0,
        customBank: 0,
        volume: 0,
        effects: 0
    };

    for (let i = 0; i < timestamps.length; i++) {
        const t = timestamps[i];
        const beatIndex = activeIndexAt(timing.beatTimes, t);
        const isTimingHere = beatIndex !== -1 && timing.beatTimes[beatIndex] === t;

        const meter = beatIndex !== -1 ? timing.meters[beatIndex] : timing.meters[0] ?? 4;
        const omitBar = beatIndex !== -1 ? timing.omitFirstBarLines[beatIndex] !== 0 : false;
        const sv = scrollAsSv ? scrollSpeedAt(timing, t) : sliderVelocityAt(timing, t);
        const kiai = isKiaiAt(timing, t);

        const zone = sampleZoneAt(samples, t);
        const bank = zone !== undefined ? bankNameToId(zone.bank) : last.bank;
        const customBank = zone !== undefined ? zone.customBank : last.customBank;
        const volume = zone?.volume ?? 100;
        const effects = (kiai ? 1 : 0) | (omitBar ? 8 : 0);

        const current: TimingSnapshot = {sv, meter, bank, customBank, volume, effects};

        // Emit an uninherited (red) timing line first; kiai is masked off so a following
        // inherited (green) line carries any non-1x SV or kiai state change cleanly.
        if (isTimingHere) {
            const bl = beatLengthAt(timing, t);
            const timingSnap: TimingSnapshot = {
                sv: 1,
                meter,
                bank,
                customBank,
                volume,
                effects: effects & ~1
            };

            lines.push(
                `${t},${bl},${timingSnap.meter},${timingSnap.bank},${timingSnap.customBank},${timingSnap.volume},1,${timingSnap.effects}`
            );
            last = timingSnap;
        }

        // Emit an inherited (green) line with `-100 / sv` only if any field differs from `last`.
        if (!isSnapshotEqual(current, last)) {
            const inheritedBl = current.sv > 0 ? -100 / current.sv : -100;
            lines.push(
                `${t},${inheritedBl},${current.meter},${current.bank},${current.customBank},${current.volume},0,${current.effects}`
            );
            last = current;
        }
    }
}

/** Emits the `[Colours]` section (up to 8 `ComboN` entries plus any custom skin colour keys). */
function writeColours(lines: string[], bm: BeatmapData): void {
    lines.push("[Colours]");

    const palette = bm.palette;
    if (!palette)
        return;

    const comboCount = Math.min(palette.combo.length, MAX_COMBO_COLOURS);
    for (let i = 0; i < comboCount; i++)
        lines.push(`Combo${i + 1}: ${formatColor(palette.combo[i])}`);

    for (const [key, c] of Object.entries(palette.custom))
        lines.push(`${key}: ${formatColor(c)}`);
}

/**
 * Emits the `[HitObjects]` section, normalizing coordinates for Taiko/Mania and encoding
 * each object kind according to `.osu` v128 syntax.
 */
function writeHitObjects(lines: string[], bm: BeatmapData, modeId: number): void {
    lines.push("[HitObjects]");

    const objects = bm.objects;
    for (let i = 0; i < objects.length; i++) {
        const obj = objects[i];
        // Taiko centers all objects at (256, 192); Mania keeps column X and fixes Y at 192.
        const px = modeId === 1 ? 256 : obj.x;
        const py = modeId === 1 || modeId === 3 ? 192 : obj.y;
        const typeMask = encodeObjectType(obj);
        const sound = obj.soundFlags;
        const bankStr = formatSampleBank(obj.samples, modeId, false);

        if (obj.kind === "slider") {
            const pathPart = formatSliderPath(obj, px, py);
            lines.push(
                `${formatF32(px)},${formatF32(py)},${obj.startTime},${typeMask},${sound},${pathPart},${bankStr}`
            );
        } else if (obj.kind === "spinner")
            lines.push(
                `${formatF32(px)},${formatF32(py)},${obj.startTime},${typeMask},${sound},${obj.endTime},${bankStr}`
            );
        else if (obj.kind === "hold")
            // Mania hold notes separate endTime and hitSample with ':' instead of ','.
            lines.push(
                `${formatF32(px)},${formatF32(py)},${obj.startTime},${typeMask},${sound},${obj.endTime}:${bankStr}`
            );
        else
            lines.push(
                `${formatF32(px)},${formatF32(py)},${obj.startTime},${typeMask},${sound},${bankStr}`
            );
    }
}

/** Packs object kind, `newCombo` flag (bit 2), and 3-bit `comboOffset` (bits 4..6) into a `.osu` type mask. */
function encodeObjectType(obj: MapObject): number {
    let type = obj.comboOffset << 4;
    if (obj.newCombo)
        type |= 4;

    switch (obj.kind) {
        case "circle":
            return type | 1;
        case "slider":
            return type | 2;
        case "spinner":
            return type | 8;
        case "hold":
            return type | 128;
    }
}

/** Converts a sample bank name (`"normal"`, `"soft"`, `"drum"`) to its `.osu` numeric ID (`0` if unknown). */
function bankNameToId(bank: string): number {
    switch (bank.toLowerCase()) {
        case "normal":
            return 1;
        case "soft":
            return 2;
        case "drum":
            return 3;
        default:
            return 0;
    }
}

/** Converts a sample bank name to TitleCase for the `[General]` `SampleSet` header. */
function bankNameToTitle(bank: string): string {
    switch (bank.toLowerCase()) {
        case "soft":
            return "Soft";
        case "drum":
            return "Drum";
        default:
            return "Normal";
    }
}

/** Binary-searches sorted sample zones for the latest zone active at or before `time` (ms). */
function sampleZoneAt(zones: readonly SampleZone[] | undefined, time: number): SampleZone | undefined {
    if (!zones || zones.length === 0 || time < zones[0].time)
        return undefined;

    let lo = 0;
    let hi = zones.length - 1;
    while (lo < hi) {
        const mid = (lo + hi + 1) >>> 1;
        if (zones[mid].time <= time)
            lo = mid;
        else
            hi = mid - 1;
    }

    return zones[lo];
}

/** Returns whether two timing-point state snapshots are field-for-field identical. */
function isSnapshotEqual(a: TimingSnapshot, b: TimingSnapshot): boolean {
    return (
        a.sv === b.sv &&
        a.meter === b.meter &&
        a.bank === b.bank &&
        a.customBank === b.customBank &&
        a.volume === b.volume &&
        a.effects === b.effects
    );
}

/**
 * Formats a number using the shortest decimal representation that round-trips identically
 * through IEEE-754 float32 (`Math.fround`), avoiding spurious float64 trailing digits.
 */
function formatF32(value: number): string {
    const f = Math.fround(value);

    if (Object.is(f, -0))
        return "-0";
    if (Number.isInteger(f) && Math.abs(f) < 1e7)
        return String(f);

    // Search 1..9 significant digits for the shortest string that parses back to the exact float32 value.
    for (let p = 1; p <= 9; p++) {
        const s = Number(f.toPrecision(p));
        if (Math.fround(s) === f)
            return String(s);
    }

    return String(f);
}

/** Formats an RGBA colour as `r,g,b,a`. */
function formatColor(color: ColorRGBA): string {
    return `${color.r},${color.g},${color.b},${color.a}`;
}

/**
 * Encodes an object's audio sample list into `.osu` `normalSet:additionSet[:index:volume:filename]` syntax.
 *
 * @param samples - Audio samples attached to the object or slider edge.
 * @param modeId - Numeric osu! mode ID (`3` = mania, which preserves custom bank index and volume).
 * @param banksOnly - When `true`, emits only `normalBank:addBank` (used for slider `edgeSets`).
 * @returns Colon-delimited sample bank string.
 */
function formatSampleBank(samples: readonly AudioSample[] | undefined, modeId: number, banksOnly: boolean): string {
    let normalBank = 0;
    let addBank = 0;
    let customBank = 0;
    let volume = 0;
    let filename = "";

    if (samples && samples.length > 0) {
        for (let i = 0; i < samples.length; i++) {
            const s = samples[i];

            if (s.name === "hitnormal" && normalBank === 0)
                normalBank = bankNameToId(s.bank);
            else if (s.name !== "hitnormal" && addBank === 0)
                addBank = bankNameToId(s.bank);

            if (s.filename && filename.length === 0)
                filename = s.filename;
            if (s.suffix && customBank === 0) {
                const parsed = Number.parseInt(s.suffix, 10);
                if (Number.isFinite(parsed))
                    customBank = parsed;
            }
        }

        volume = samples[0].volume;
    }

    if (banksOnly)
        return `${normalBank}:${addBank}`;

    // Non-mania modes zero out customBank and volume on hit objects to match osu! C# LegacyBeatmapEncoder.
    if (modeId !== 3) {
        customBank = 0;
        volume = 0;
    }

    return `${normalBank}:${addBank}:${customBank}:${volume}:${filename}`;
}

/**
 * Encodes a slider's curve anchors, span count, pixel length, edge hit-sound flags, and edge sample sets.
 *
 * @param obj - Slider hit object whose anchors are stored relative to `(ox, oy)`.
 * @param ox - Playfield origin X coordinate in osu!px.
 * @param oy - Playfield origin Y coordinate in osu!px.
 * @returns Comma-separated slider payload fields for the `[HitObjects]` line.
 */
function formatSliderPath(obj: SliderObject, ox: number, oy: number): string {
    const anchors = obj.anchors;
    let out = "";

    // Emit curve-type tokens (with explicit v128 B-spline degree when set) and absolute anchor coordinates.
    for (let i = 0; i < anchors.length; i++) {
        const a = anchors[i];

        if (a.curve !== undefined) {
            switch (a.curve) {
                case CurveType.BSpline:
                    out += a.degree !== undefined && a.degree > 0 ? `B${a.degree}|` : "B|";
                    break;

                case CurveType.Catmull:
                    out += "C|";
                    break;

                case CurveType.PerfectCurve:
                    out += "P|";
                    break;

                case CurveType.Linear:
                    out += "L|";
                    break;
            }
        }
        // Anchor 0 coincides with the slider head (ox, oy) and is omitted from the pipe-separated point list.
        if (i !== 0) {
            out += `${formatF32(ox + a.x)}:${formatF32(oy + a.y)}`;
            out += i !== anchors.length - 1 ? "|" : ",";
        }
    }

    if (anchors.length <= 1) {
        if (out.endsWith("|"))
            out = out.slice(0, -1);
        out += ",";
    }

    const spans = obj.repeats + 1;
    const dist = obj.expectedDistance ?? getSliderCurve(obj, false).distance;
    out += `${spans},${dist},`;

    // Edge hit-sound flags (`spans + 1` nodes: head, each repeat edge, and tail).
    const nodeSamples = obj.nodeSamples;
    const nodeSoundFlags = obj.nodeSoundFlags;
    for (let i = 0; i <= spans; i++) {
        const nodeSound = nodeSamples && i < nodeSamples.length
            ? samplesToSoundFlags(nodeSamples[i])
            : nodeSoundFlags && i < nodeSoundFlags.length
                ? nodeSoundFlags[i]
                : 0;

        out += `${nodeSound}${i !== spans ? "|" : ","}`;
    }

    // Edge sample bank pairs (`normalSet:additionSet` per slider node).
    for (let i = 0; i <= spans; i++) {
        const nodeBank = nodeSamples && i < nodeSamples.length
            ? formatSampleBank(nodeSamples[i], 0, true)
            : "0:0";

        out += `${nodeBank}${i !== spans ? "|" : ""}`;
    }

    return out;
}

/** Reconstructs a `SoundFlag` bitmask from a list of resolved `AudioSample` entries. */
function samplesToSoundFlags(samples: readonly AudioSample[]): number {
    let mask = SoundFlag.None;
    for (let i = 0; i < samples.length; i++) {
        switch (samples[i].name) {
            case "hitwhistle":
                mask |= SoundFlag.Whistle;
                break;

            case "hitfinish":
                mask |= SoundFlag.Finish;
                break;

            case "hitclap":
                mask |= SoundFlag.Clap;
                break;
        }
    }

    return mask;
}