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

import {inspect} from "node:util";
import {CountdownType} from "../Enums/CountdownType";
import type {HitObject} from "../Ruleset/Objects/HitObject";
import {affectsCombo} from "../Ruleset/Score/HitResult";
import {sum} from "../Utils/Array";
import {toF32} from "../Utils/ConvertNumber.ts";
import {BeatmapDifficulty} from "./Sections/BeatmapDifficulty.ts";
import {BeatmapInfo} from "./Sections/BeatmapInfo";
import {BeatmapMetadata} from "./Sections/BeatmapMetadata";
import {ControlPointInfo} from "./Sections/ControlPointInfo";
import type {BreakPeriod} from "./Timing/BreakPeriod";

/**
 * Represents a decoded osu! beatmap, containing its metadata, difficulty settings,
 * timing and control points, break periods, and hit objects.
 *
 * @typeParam T - Hit object type held by {@link hitObjects}.
 */
export class Beatmap<T extends HitObject = HitObject> {
    private _beatmapInfo: BeatmapInfo;
    private _difficulty: BeatmapDifficulty = new BeatmapDifficulty();

    /** Timing, difficulty, effect, and sample control points for this beatmap. */
    public controlPoints = new ControlPointInfo();
    /** Break intervals during which gameplay pauses. */
    public breaks: BreakPeriod[] = [];
    /** Ordered list of hit objects that make up the beatmap. */
    public hitObjects: T[] = [];

    /** Time in milliseconds to wait before the audio track starts playing. */
    public audioLeadIn = 0;
    /** Leniency controlling how closely spaced objects stack together, stored as a 32-bit float. */
    public stackLeniency = toF32(0.7);
    /** Whether osu!mania uses the special N+1 key layout. */
    public specialStyle = false;
    /** Whether letterboxing bars are shown during break periods. */
    public letterboxInBreaks = false;
    /** Whether the storyboard targets a widescreen aspect ratio. */
    public widescreenStoryboard = true;
    /** Whether a flashing-lights warning is displayed before the beatmap starts. */
    public epilepsyWarning = false;
    /** Whether hit sound playback pitch scales with the current clock rate. */
    public samplesMatchPlaybackRate = false;
    /** Editor distance-snap multiplier used when placing objects. */
    public distanceSpacing = 1;
    /** Editor grid spacing in osu!pixels. */
    public gridSize = 0;
    /** Editor timeline zoom level. */
    public timelineZoom = 1;
    /** Countdown speed shown before the first hit object. */
    public countdown = CountdownType.None;
    /** Number of beats to shift the countdown earlier relative to the first hit object. */
    public countdownOffset = 0;
    /** Editor bookmark timestamps, in milliseconds. */
    public bookmarks: number[] = [];
    /** Saved slider velocity multiplier presets from the editor section. */
    public sliderVelocityPresets: number[] = [0.75, 1, 1.5];
    /** Beatmap file format version (defaults to 128 for modern beatmaps). */
    public version = 128;

    /** Creates an empty beatmap initialized with placeholder metadata and default difficulty values. */
    constructor() {
        const newBeatmapInfo = new BeatmapInfo(
            undefined,
            undefined,
            new BeatmapMetadata(
                "Unknown",
                undefined,
                "Unknown",
                undefined,
                "Unknown Creator",
            ),
        );
        newBeatmapInfo.difficultyName = "Normal";
        newBeatmapInfo.difficulty = this.difficulty;

        this._beatmapInfo = newBeatmapInfo;
    }

    /**
     * Metadata and descriptive info for this beatmap.
     * Assigning a new value also updates {@link difficulty} with a clone of the incoming info's difficulty.
     */
    public get beatmapInfo(): BeatmapInfo {
        return this._beatmapInfo;
    }

    public set beatmapInfo(value: BeatmapInfo) {
        this._beatmapInfo = value;
        this.difficulty = this._beatmapInfo.difficulty.clone();
    }

    /**
     * Base difficulty parameters (AR, CS, OD, HP, and slider settings) for this beatmap.
     * Assigning a new value syncs a cloned copy back onto {@link beatmapInfo}.
     */
    public get difficulty(): BeatmapDifficulty {
        return this._difficulty;
    }

    public set difficulty(value: BeatmapDifficulty) {
        this._difficulty = value;
        this._beatmapInfo.difficulty = this._difficulty.clone();
    }

    /** Total duration of all break periods combined, in milliseconds. */
    public get totalBreakTime(): number {
        return sum(this.breaks, b => b.duration);
    }

    /** Creates a shallow copy of this beatmap instance while preserving its prototype. */
    public clone(): this {
        return Object.assign(Object.create(Object.getPrototypeOf(this)), this);
    }

    /**
     * Returns summary statistics for this beatmap.
     * Ruleset-specific beatmap subclasses override this to report mode-dependent breakdowns.
     */
    public getStatistics(): string[] {
        return [];
    }

    /** Maximum achievable combo across all hit objects and their combo-bearing nested objects. */
    public get maxCombo(): number {
        let combo = 0;

        const addCombo = (hitObject: HitObject) => {
            if (affectsCombo(hitObject.judgement.maxResult))
                combo++;

            for (const nested of hitObject.nestedHitObjects)
                addCombo(nested);
        };

        for (const hitObject of this.hitObjects)
            addCombo(hitObject);

        return combo;
    }

    [inspect.custom](): string {
        return `${this.constructor.name}(${inspect(this.beatmapInfo)}, ${this.hitObjects.length} objects)`;
    }
}
