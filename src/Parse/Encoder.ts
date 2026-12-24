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

import {LegacyEffectFlags} from "../Enums/LegacyEffectFlags";
import {LegacyEventType} from "../Enums/LegacyEventType";
import {LegacyHitObjectType} from "../Enums/LegacyHitObjectType";
import {LegacyHitSoundType} from "../Enums/LegacyHitSoundType";
import {LegacySampleBank} from "../Enums/LegacySampleBank";
import {SplineType} from "../Enums/SplineType";
import {isHasComboColours} from "../Interfaces/HasComboColours";
import {isHasCustomColours} from "../Interfaces/HasCustomColours";
import {isHasColumn} from "../Interfaces/HitObjects/HasColumn";
import {isHasCombo} from "../Interfaces/HitObjects/HasCombo";
import {type HasDuration, isHasDuration} from "../Interfaces/HitObjects/HasDuration";
import {type HasPath, isHasPath} from "../Interfaces/HitObjects/HasPath";
import {isHasPathWithRepeats} from "../Interfaces/HitObjects/HasPathWithRepeats";
import {isHasPosition} from "../Interfaces/HitObjects/HasPosition";
import {isHasRepeats, spanCount} from "../Interfaces/HitObjects/HasRepeats";
import {isHasSliderVelocity} from "../Interfaces/HitObjects/HasSliderVelocity";
import {isHasXPosition} from "../Interfaces/HitObjects/HasXPosition";
import type {HitObject} from "../Ruleset/Objects/HitObject";
import {toF32, toInt, tryParseInt} from "../Utils/ConvertNumber";
import {TextWriter} from "../Utils/TextWriter";
import {Vector2} from "../Utils/Vector2";
import {FileHitSampleInfo, HitSampleInfo, LegacyHitSampleInfo} from "./Audio";
import type {Beatmap} from "./Beatmap";
import {BeatmapDecoder, type Color4} from "./Decoder";
import {LegacyControlPointInfo} from "./Sections/ControlPointInfo";
import type {ControlPointGroup} from "./Sections/ControlPoints/ControlPointGroup";
import {DifficultyControlPoint} from "./Sections/ControlPoints/DifficultyControlPoint";
import {LegacySampleControlPoint, SampleControlPoint} from "./Sections/ControlPoints/SampleControlPoint";
import {TimingControlPoint} from "./Sections/ControlPoints/TimingControlPoint";

/** Serializes a {@link Beatmap} into `.osu` file text using the osu!lazer format (`v128`). */
export class BeatmapEncoder {
    /** First `.osu` file format version produced by osu!lazer (`v128`), supporting floating-point coordinates and explicit B-spline degrees. */
    public static readonly FIRST_LAZER_VERSION = 128;

    private readonly _beatmap: Beatmap;
    private readonly _rulesetID: number;

    /**
     * Creates an encoder for the given beatmap.
     *
     * @param beatmap - Beatmap to serialize; its ruleset ID must be between `0` and `3`.
     * @throws If the beatmap's ruleset ID is outside `0`–`3`.
     */
    constructor(beatmap: Beatmap) {
        this._beatmap = beatmap;
        this._rulesetID = beatmap.beatmapInfo.ruleset.ID;

        if (this._rulesetID < 0 || this._rulesetID > 3)
            throw new Error(
                `Invalid ruleset ID: ${this._rulesetID}`
            );
    }

    /** Serializes the beatmap into a CRLF-delimited `.osu` file string. */
    public encodeToString(): string {
        const writer = new TextWriter("\r\n");
        this.encode(writer);

        return writer.toString();
    }

    /**
     * Writes the file format header and all `.osu` sections in standard order into `writer`.
     *
     * @param writer - Output text writer receiving the encoded lines.
     */
    protected encode(writer: TextWriter): void {
        writer.writeLine(`osu file format v${BeatmapEncoder.FIRST_LAZER_VERSION}`);

        writer.writeLine();
        this.encodeGeneral(writer);

        writer.writeLine();
        this.encodeEditor(writer);

        writer.writeLine();
        this.encodeMetadata(writer);

        writer.writeLine();
        this.encodeDifficulty(writer);

        writer.writeLine();
        this.encodeEvents(writer);

        writer.writeLine();
        this.encodeControlPoints(writer);

        writer.writeLine();
        this.encodeColours(writer);

        writer.writeLine();
        this.encodeHitObjects(writer);
    }

    /** Writes the `[General]` section including audio path, lead-in, preview time, countdown, default sample set, stack leniency, mode, and playback flags. */
    private encodeGeneral(writer: TextWriter): void {
        writer.writeLine("[General]");

        const audioFile = this._beatmap.beatmapInfo.metadata.audioFile;
        if (audioFile !== "")
            writer.writeLine(`AudioFilename: ${audioFile.split(/[\\/]/).at(-1) ?? ""}`);

        writer.writeLine(`AudioLeadIn: ${this._beatmap.audioLeadIn}`);
        writer.writeLine(`PreviewTime: ${this._beatmap.beatmapInfo.metadata.previewTime}`);
        writer.writeLine(`Countdown: ${this._beatmap.countdown}`);

        const samplePoint = (this._beatmap.controlPoints instanceof LegacyControlPointInfo
            ? this._beatmap.controlPoints.samplePoints.at(0)
            : undefined) ?? SampleControlPoint.default;

        writer.writeLine(`SampleSet: ${LegacySampleBank[this.toLegacySampleBank(samplePoint.sampleBank)]}`);
        writer.writeLine(`StackLeniency: ${formatF32(this._beatmap.stackLeniency)}`);
        writer.writeLine(`Mode: ${this._rulesetID}`);
        writer.writeLine(`LetterboxInBreaks: ${this._beatmap.letterboxInBreaks ? "1" : "0"}`);

        if (this._beatmap.epilepsyWarning)
            writer.writeLine(`EpilepsyWarning: 1`);

        if (this._beatmap.countdownOffset > 0)
            writer.writeLine(`CountdownOffset: ${this._beatmap.countdownOffset}`);

        if (this._rulesetID === 3)
            writer.writeLine(`SpecialStyle: ${this._beatmap.specialStyle ? "1" : "0"}`);

        writer.writeLine(`WidescreenStoryboard: ${this._beatmap.widescreenStoryboard ? "1" : "0"}`);

        if (this._beatmap.samplesMatchPlaybackRate)
            writer.writeLine(`SamplesMatchPlaybackRate: 1`);
    }

    /** Writes the `[Editor]` section including bookmarks, spacing, beat divisor, grid size, timeline zoom, and slider velocity presets. */
    private encodeEditor(writer: TextWriter): void {
        writer.writeLine("[Editor]");

        if (this._beatmap.bookmarks.length > 0) {
            const bookmarks = this._beatmap.bookmarks.map(b => b.toString()).join(",");
            writer.writeLine(`Bookmarks: ${bookmarks}`);
        }

        writer.writeLine(`DistanceSpacing: ${this._beatmap.distanceSpacing}`);
        writer.writeLine(`BeatDivisor: ${this._beatmap.beatmapInfo.beatDivisor}`);
        writer.writeLine(`GridSize: ${this._beatmap.gridSize}`);
        writer.writeLine(`TimelineZoom: ${this._beatmap.timelineZoom}`);

        const velocityPresets = this._beatmap.sliderVelocityPresets.map(sv => sv.toString()).join(",");
        writer.writeLine(`VelocityPresets: ${velocityPresets}`);
    }

    /** Writes the `[Metadata]` section with song info, creator, difficulty name, tags, and positive beatmap/set IDs. */
    private encodeMetadata(writer: TextWriter): void {
        writer.writeLine("[Metadata]");

        const metadata = this._beatmap.beatmapInfo.metadata;
        writer.writeLine(`Title: ${metadata.title}`);

        if (metadata.titleUnicode !== undefined && metadata.titleUnicode !== "")
            writer.writeLine(`TitleUnicode: ${metadata.titleUnicode}`);

        writer.writeLine(`Artist: ${metadata.artist}`);

        if (metadata.artistUnicode !== undefined && metadata.artistUnicode !== "")
            writer.writeLine(`ArtistUnicode: ${metadata.artistUnicode}`);

        writer.writeLine(`Creator: ${metadata.author}`);
        writer.writeLine(`Version: ${this._beatmap.beatmapInfo.difficultyName}`);

        if (metadata.source !== undefined && metadata.source !== "")
            writer.writeLine(`Source: ${metadata.source}`);

        if (metadata.tags !== "")
            writer.writeLine(`Tags: ${metadata.tags}`);

        if (this._beatmap.beatmapInfo.id > 0)
            writer.writeLine(`BeatmapID: ${this._beatmap.beatmapInfo.id}`);

        if (this._beatmap.beatmapInfo.setID > 0)
            writer.writeLine(`BeatmapSetID: ${this._beatmap.beatmapInfo.setID}`);
    }

    /** Writes the `[Difficulty]` section with `float32`-formatted HP, CS, OD, AR, and slider parameters. */
    private encodeDifficulty(writer: TextWriter): void {
        writer.writeLine("[Difficulty]");

        const difficulty = this._beatmap.difficulty;
        writer.writeLine(`HPDrainRate: ${formatF32(difficulty.drainRate)}`);
        writer.writeLine(`CircleSize: ${formatF32(difficulty.circleSize)}`);
        writer.writeLine(`OverallDifficulty: ${formatF32(difficulty.overallDifficulty)}`);
        writer.writeLine(`ApproachRate: ${formatF32(difficulty.approachRate)}`);
        writer.writeLine(`SliderMultiplier: ${difficulty.sliderMultiplier}`);
        writer.writeLine(`SliderTickRate: ${difficulty.sliderTickRate}`);
    }

    /** Writes the `[Events]` section containing the background image event (when present) and break periods. */
    private encodeEvents(writer: TextWriter): void {
        writer.writeLine("[Events]");

        if (this._beatmap.beatmapInfo.metadata.backgroundFile !== "")
            writer.writeLine(
                `${LegacyEventType.Background},0,"${this._beatmap.beatmapInfo.metadata.backgroundFile}",0,0`
            );

        writer.writeLine("// Break Periods");
        for (const b of this._beatmap.breaks)
            writer.writeLine(`${LegacyEventType.Break},${b.startTime},${b.endTime}`);
    }

    /**
     * Writes the `[TimingPoints]` section by synthesizing legacy difficulty and sample control points
     * from hit objects (and effect scroll speeds for taiko/mania) and emitting uninherited and
     * non-redundant inherited lines.
     */
    private encodeControlPoints(writer: TextWriter): void {
        const legacyCP = new LegacyControlPointInfo();

        for (const point of this._beatmap.controlPoints.allControlPoints)
            legacyCP.add(point.time, point.clone());

        writer.writeLine("[TimingPoints]");

        let lastRelevantSamplePoint: SampleControlPoint | undefined;
        let lastRelevantDifficultyPoint: DifficultyControlPoint | undefined;

        const scrollSpeedAsSliderVelocity = this._rulesetID === 1 || this._rulesetID === 3;

        const collectDifficultyPoints = (hitObjects: HitObject[]): DifficultyControlPoint[] => {
            const difficultyPoints: DifficultyControlPoint[] = [];

            if (scrollSpeedAsSliderVelocity)
                return [];

            for (const hitObject of hitObjects) {
                if (isHasSliderVelocity(hitObject)) {
                    const difficultyPoint = new DifficultyControlPoint();
                    difficultyPoint.time = hitObject.startTime;
                    difficultyPoint.sliderVelocity = hitObject.sliderVelocityMultiplier;

                    difficultyPoints.push(difficultyPoint);
                }
            }

            return difficultyPoints;
        };

        const extractDifficultyPoints = (hitObjects: HitObject[]) => {
            const difficultyPoints = collectDifficultyPoints(hitObjects).sort(
                (dp1, dp2) => dp1.time - dp2.time
            );
            for (const difficultyPoint of difficultyPoints) {
                if (!difficultyPoint.isRedundant(lastRelevantDifficultyPoint)) {
                    legacyCP.add(difficultyPoint.time, difficultyPoint);
                    lastRelevantDifficultyPoint = difficultyPoint;
                }
            }
        };

        const collectSamplePoints = (hitObjects: HitObject[]): SampleControlPoint[] => {
            const samplePoints: SampleControlPoint[] = [];

            for (const hitObject of hitObjects) {
                if (isHasRepeats(hitObject)) {
                    const spanDuration = hitObject.duration / spanCount(hitObject);

                    for (let i = 0; i < hitObject.nodeSamples.length; ++i) {
                        const nodeTime = hitObject.startTime + i * spanDuration;

                        if (hitObject.nodeSamples[i].length > 0)
                            samplePoints.push(this.createSamplePointFor(nodeTime, hitObject.nodeSamples[i]));

                        if (
                            spanDuration > BeatmapDecoder.control_point_leniency + 1
                            && hitObject.samples.length > 0
                            && i < hitObject.nodeSamples.length - 1
                        ) {
                            const time = nodeTime + BeatmapDecoder.control_point_leniency + 1;
                            samplePoints.push(this.createSamplePointFor(time, hitObject.samples));
                        }
                    }
                } else if (hitObject.samples.length > 0)
                    samplePoints.push(this.createSamplePointFor(hitObject.getEndTime(), hitObject.samples));

                for (const nested of collectSamplePoints(hitObject.nestedHitObjects))
                    samplePoints.push(nested);
            }

            return samplePoints;
        };

        const extractSamplePoints = (hitObjects: HitObject[]) => {
            const samplePoints = collectSamplePoints(hitObjects).sort(
                (sp1, sp2) => sp1.time - sp2.time
            );

            for (const point of samplePoints) {
                if (!point.isRedundant(lastRelevantSamplePoint)) {
                    legacyCP.add(point.time, point);
                    lastRelevantSamplePoint = point;
                }
            }
        };

        extractDifficultyPoints(this._beatmap.hitObjects);
        extractSamplePoints(this._beatmap.hitObjects);

        if (scrollSpeedAsSliderVelocity) {
            for (const point of legacyCP.effectPoints) {
                const difficultyPoint = new DifficultyControlPoint();
                difficultyPoint.sliderVelocityMin = 0.01;
                difficultyPoint.sliderVelocity = point.scrollSpeed;

                legacyCP.add(point.time, difficultyPoint);
            }
        }

        let lastControlPointProperties = new LegacyControlPointProperties();

        for (const group of legacyCP.groups) {
            const groupTimingPoint = group.controlPoints.find(c => c instanceof TimingControlPoint);

            const getLegacyControlPointProperties = (
                group: ControlPointGroup, updateSampleBank: boolean
            ): LegacyControlPointProperties => {
                const timingPoint = legacyCP.timingPointAt(group.time);
                const difficultyPoint = legacyCP.difficultyPointAt(group.time);
                const samplePoint = legacyCP.samplePointAt(group.time);
                const effectPoint = legacyCP.effectPointAt(group.time);
                const tempHitSample = samplePoint.applyTo(new LegacyHitSampleInfo(""));
                const customSampleBank = this.toLegacyCustomSampleBank(tempHitSample);

                let effectFlags = LegacyEffectFlags.None;
                if (effectPoint.kiaiMode)
                    effectFlags |= LegacyEffectFlags.Kiai;
                if (timingPoint.omitFirstBarLine)
                    effectFlags |= LegacyEffectFlags.OmitFirstBarLine;

                const CPProperties = new LegacyControlPointProperties();
                CPProperties.sliderVelocity = difficultyPoint.sliderVelocity;
                CPProperties.timingSignature = timingPoint.timeSignature.numerator;
                CPProperties.sampleBank = updateSampleBank
                    ? this.toLegacySampleBank(tempHitSample.bank)
                    : lastControlPointProperties.sampleBank;

                CPProperties.customSampleBank = customSampleBank >= 0
                    ? customSampleBank
                    : lastControlPointProperties.customSampleBank;

                CPProperties.sampleVolume = tempHitSample.volume;
                CPProperties.effectFlags = effectFlags;

                return CPProperties;
            };

            const controlPointProperties = getLegacyControlPointProperties(
                group, groupTimingPoint !== undefined
            );

            if (groupTimingPoint !== undefined) {
                writer.write(`${groupTimingPoint.time},`);
                writer.write(`${groupTimingPoint.beatLength},`);

                const timingPointProperties = controlPointProperties.copy();
                timingPointProperties.sliderVelocity = 1;
                timingPointProperties.effectFlags &= ~LegacyEffectFlags.Kiai;

                this.outputControlPointAt(writer, timingPointProperties, true);
                lastControlPointProperties = timingPointProperties;
            }

            if (controlPointProperties.isRedundant(lastControlPointProperties))
                continue;

            writer.write(`${group.time},`);
            writer.write(`${-100 / controlPointProperties.sliderVelocity},`);
            this.outputControlPointAt(writer, controlPointProperties, false);
            lastControlPointProperties = controlPointProperties;
        }
    }

    /** Writes the `[Colours]` section with up to {@link BeatmapDecoder.max_combo_colour_count} combo colors and any custom named colors as 8-bit RGBA tuples. */
    private encodeColours(writer: TextWriter): void {
        writer.writeLine("[Colours]");

        const lines: string[] = [];
        const fmt = (c: Color4) =>
            [c.r, c.g, c.b, c.a].map(v => toInt(toF32(v * 255))).join(",");

        const comboColours = isHasComboColours(this._beatmap)
            ? (this._beatmap.comboColours ?? [])
            : [];

        comboColours
            .slice(0, BeatmapDecoder.max_combo_colour_count)
            .forEach((c, i) => {
                lines.push(`Combo${i + 1}: ${fmt(c)}`);
            });

        if (isHasCustomColours(this._beatmap)) {
            for (const [key, c] of Object.entries(this._beatmap.customColours))
                lines.push(`${key}: ${fmt(c)}`);
        }

        if (lines.length === 0)
            return;

        for (const l of lines)
            writer.writeLine(l);
    }

    /**
     * Writes the `[HitObjects]` section, converting ruleset-specific positions (including osu!mania columns),
     * object types, paths, durations, hit sounds, and sample banks into `.osu` CSV lines.
     */
    private encodeHitObjects(writer: TextWriter): void {
        writer.writeLine("[HitObjects]");

        if (this._beatmap.hitObjects.length === 0)
            return;

        for (const hitObject of this._beatmap.hitObjects) {
            let position: Vector2;

            switch (this._rulesetID) {
                case 0:
                case 2:
                    position = isHasPosition(hitObject) ? hitObject.position : new Vector2(256, 192);
                    break;

                case 3: {
                    if (isHasColumn(hitObject)) {
                        const totalColumns = toInt(
                            Math.max(1, this._beatmap.difficulty.circleSize)
                        );
                        const x = toInt(Math.floor(toF32(hitObject.column + 0.5) * toF32(512 / totalColumns)));
                        position = new Vector2(x, 192);
                    } else {
                        const x = isHasXPosition(hitObject) ? hitObject.x : 256;
                        position = new Vector2(x, 192);
                    }
                    break;
                }

                default:
                    position = new Vector2(256, 192);
                    break;
            }

            writer.write(`${formatF32(position.x)},`);
            writer.write(`${formatF32(position.y)},`);
            writer.write(`${hitObject.startTime},`);
            writer.write(`${toInt(this.getObjectType(hitObject))},`);
            writer.write(`${toInt(this.toLegacyHitSoundType(hitObject.samples))},`);

            if (isHasPath(hitObject)) {
                this.addPath(writer, hitObject, position);
                writer.write(this.getSampleBank(hitObject.samples));
            } else {
                if (isHasDuration(hitObject))
                    this.addEndTime(writer, hitObject);

                writer.write(this.getSampleBank(hitObject.samples));
            }

            writer.writeLine();
        }
    }

    /** Maps a sample bank name (`"normal"`, `"soft"`, `"drum"`) to its {@link LegacySampleBank} enum value, or `None` if unrecognized. */
    private toLegacySampleBank(sampleBank?: string): LegacySampleBank {
        switch (sampleBank?.toLowerCase()) {
            case HitSampleInfo.bank_normal:
                return LegacySampleBank.Normal;

            case HitSampleInfo.bank_soft:
                return LegacySampleBank.Soft;

            case HitSampleInfo.bank_drum:
                return LegacySampleBank.Drum;

            default:
                return LegacySampleBank.None;
        }
    }

    /** Synthesizes a {@link LegacySampleControlPoint} at `time` summarizing the maximum volume, normal bank, and highest custom sample index across `sample`. */
    private createSamplePointFor(time: number, sample: HitSampleInfo[]): SampleControlPoint {
        const volume = Math.max(...sample.map(s => s.volume));
        const bank = sample
                .filter(s => s.name === HitSampleInfo.hit_normal)
                .map(s => s.bank)[0]
            ?? sample.map(s => s.bank)[0];

        const customIndex = Math.max(...sample.map(s => {
            if (s instanceof LegacyHitSampleInfo)
                return s.customSampleBank;
            else {
                const index = tryParseInt(s.suffix);
                if (index !== undefined)
                    return index;

                return s.useBeatmapSamples ? 1 : -1;
            }
        }));

        const legacySP = new LegacySampleControlPoint();
        legacySP.time = time;
        legacySP.sampleVolume = volume;
        legacySP.sampleBank = bank;
        legacySP.customSampleBank = customIndex;

        return legacySP;
    }

    /** Extracts the legacy custom sample bank index from a {@link LegacyHitSampleInfo}, returning `0` for other sample types. */
    private toLegacyCustomSampleBank(hitSampleInfo?: HitSampleInfo): number {
        if (hitSampleInfo instanceof LegacyHitSampleInfo)
            return hitSampleInfo.customSampleBank;

        return 0;
    }

    /** Writes the trailing CSV fields (time signature, sample bank, custom bank, volume, uninherited flag, and effect flags) of a `[TimingPoints]` line. */
    private outputControlPointAt(
        writer: TextWriter, controlPoint: LegacyControlPointProperties, isTimingPoint: boolean
    ): void {
        writer.write(`${controlPoint.timingSignature.toString()},`);
        writer.write(`${controlPoint.sampleBank.toString()},`);
        writer.write(`${controlPoint.customSampleBank.toString()},`);
        writer.write(`${controlPoint.sampleVolume.toString()},`);
        writer.write(`${isTimingPoint ? "1" : "0"},`);
        writer.write(`${controlPoint.effectFlags.toString()}`);
        writer.writeLine();
    }

    /** Computes the legacy hit object type bitmask encoding combo offset, new-combo flag, and shape (circle, slider, spinner, or mania hold). */
    private getObjectType(hitObject: HitObject): LegacyHitObjectType {
        let type = 0;

        if (isHasCombo(hitObject)) {
            type = (hitObject.comboOffset << 4) as LegacyHitObjectType;

            if (hitObject.newCombo)
                type |= LegacyHitObjectType.NewCombo;
        }

        if (isHasPath(hitObject))
            type |= LegacyHitObjectType.Slider;
        else if (isHasDuration(hitObject)) {
            if (this._rulesetID === 3)
                type |= LegacyHitObjectType.Hold;
            else
                type |= LegacyHitObjectType.Spinner;
        } else
            type |= LegacyHitObjectType.Circle;

        return type;
    }

    /** Combines whistle, finish, and clap samples in `samples` into a {@link LegacyHitSoundType} bitmask. */
    private toLegacyHitSoundType(samples: HitSampleInfo[]): LegacyHitSoundType {
        let type = LegacyHitSoundType.None;

        for (const sample of samples) {
            switch (sample.name) {
                case HitSampleInfo.hit_whistle:
                    type |= LegacyHitSoundType.Whistle;
                    break;

                case HitSampleInfo.hit_finish:
                    type |= LegacyHitSoundType.Finish;
                    break;

                case HitSampleInfo.hit_clap:
                    type |= LegacyHitSoundType.Clap;
                    break;
            }
        }

        return type;
    }

    /** Writes a slider's curve segments, absolute control point coordinates, span count, pixel length, and per-node hit sounds and sample banks. */
    private addPath(writer: TextWriter, pathObj: HasPath, position: Vector2): void {
        for (let i = 0; i < pathObj.path.controlPoints.length; i++) {
            const point = pathObj.path.controlPoints[i];

            if (point.type !== undefined) {
                switch (point.type.type) {
                    case SplineType.BSpline:
                        writer.write(
                            point.type.degree !== undefined && point.type.degree > 0
                                ? `B${point.type.degree}|`
                                : "B|"
                        );
                        break;

                    case SplineType.Catmull:
                        writer.write("C|");
                        break;

                    case SplineType.PerfectCurve:
                        writer.write("P|");
                        break;

                    case SplineType.Linear:
                        writer.write("L|");
                        break;
                }
            }

            if (i !== 0) {
                writer.write(
                    `${formatF32(position.x + point.position.x)}:${formatF32(position.y + point.position.y)}`
                );
                writer.write(i !== pathObj.path.controlPoints.length - 1 ? "|" : ",");
            }
        }

        const curveObj = isHasPathWithRepeats(pathObj) ? pathObj : undefined;

        writer.write(`${(curveObj?.repeatCount ?? 0) + 1},`);
        writer.write(`${pathObj.path.expectedDistance ?? pathObj.path.distance},`);

        if (curveObj !== undefined) {
            for (let i = 0; i < spanCount(curveObj) + 1; i++) {
                writer.write(
                    `${i < curveObj.nodeSamples.length ? this.toLegacyHitSoundType(curveObj.nodeSamples[i]) : 0}`
                );
                writer.write(i !== spanCount(curveObj) ? "|" : ",");
            }

            for (let i = 0; i < spanCount(curveObj) + 1; i++) {
                writer.write(
                    i < curveObj.nodeSamples.length ? this.getSampleBank(curveObj.nodeSamples[i], true) : "0:0"
                );
                writer.write(i !== spanCount(curveObj) ? "|" : ",");
            }
        }
    }

    /** Formats the colon-delimited sample bank string (`normalBank:additionBank[:customIndex:volume:filename]`), zeroing custom index and volume outside osu!mania. */
    private getSampleBank(samples: HitSampleInfo[], banksOnly: boolean = false): string {
        const normalBank = this.toLegacySampleBank(
            samples.find(s => s.name === HitSampleInfo.hit_normal)?.bank
        );
        const addBank = this.toLegacySampleBank(
            samples.find(s => s.name !== "" && s.name !== HitSampleInfo.hit_normal && !s.editorAutoBank)?.bank
        );

        const writer = new TextWriter();
        writer.write(`${normalBank}:`);
        writer.write(`${addBank}`);

        if (!banksOnly) {
            let customSampleBank = this.toLegacyCustomSampleBank(samples.find(s => s.name !== ""));
            let volume = samples.at(0)?.volume ?? 100;
            const sampleFilename =
                samples.find(s => s instanceof FileHitSampleInfo)?.lookupNames[0] ?? "";

            if (this._rulesetID !== 3) {
                customSampleBank = 0;
                volume = 0;
            }

            writer.write(":");
            writer.write(`${customSampleBank}:`);
            writer.write(`${volume}:`);
            writer.write(`${sampleFilename}`);
        }

        return writer.toString();
    }

    /** Writes a spinner or hold note's end timestamp followed by `,` (spinner) or `:` (osu!mania hold). */
    private addEndTime(writer: TextWriter, obj: HitObject & HasDuration): void {
        const type = this.getObjectType(obj);

        let suffix = ",";
        if (type === LegacyHitObjectType.Hold)
            suffix = ":";

        writer.write(`${obj.endTime}${suffix}`);
    }
}

class LegacyControlPointProperties {
    public sliderVelocity: number = 0;
    public timingSignature: number = 0;
    public sampleBank: number = 0;
    public customSampleBank: number = 0;
    public sampleVolume: number = 0;
    public effectFlags: LegacyEffectFlags = LegacyEffectFlags.None;

    public copy(): LegacyControlPointProperties {
        const copied = new LegacyControlPointProperties();
        copied.sliderVelocity = this.sliderVelocity;
        copied.timingSignature = this.timingSignature;
        copied.sampleBank = this.sampleBank;
        copied.customSampleBank = this.customSampleBank;
        copied.sampleVolume = this.sampleVolume;
        copied.effectFlags = this.effectFlags;

        return copied;
    }

    public isRedundant(other: LegacyControlPointProperties): boolean {
        return this.sliderVelocity === other.sliderVelocity
            && this.timingSignature === other.timingSignature
            && this.sampleBank === other.sampleBank
            && this.customSampleBank === other.customSampleBank
            && this.sampleVolume === other.sampleVolume
            && this.effectFlags === other.effectFlags;
    }
}

/** Formats a number as the shortest decimal string that round-trips identically through `float32`, preserving `-0`. */
function formatF32(value: number): string {
    const f = toF32(value);

    if (Object.is(f, -0))
        return "-0"

    if (Number.isInteger(f) && f > -1e-7 && f < 1e7)
        return String(f)

    for (let p = 1; p <= 9; p++) {
        const s = Number(f.toPrecision(p));
        if (toF32(s) === f)
            return String(s);
    }

    return String(f);
}