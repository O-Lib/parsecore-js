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

import type {IBeatmapConverter} from "../Interfaces/IBeatmapConverter";
import {Beatmap} from "../Parse/Beatmap";
import type {HitObject} from "./Objects/HitObject";

/** Constructor signature matching a ruleset's target {@link HitObject} base class. */
export type HitObjectCtor<T extends HitObject> = abstract new (...args: unknown[]) => T

/**
 * Base converter that transforms a decoded or foreign-ruleset beatmap into hit objects for a target ruleset.
 *
 * @typeParam T - Target ruleset hit object type produced by conversion.
 */
export abstract class BeatmapConverter<T extends HitObject> implements IBeatmapConverter {

    /**
     * Initializes a converter for the given source beatmap.
     *
     * @param beatmap - Source beatmap to convert.
     */
    protected constructor(
        public readonly beatmap: Beatmap,
    ) {
    }

    /** Checks whether {@link beatmap} contains the data required for conversion into this ruleset. */
    public abstract canConvert(): boolean;

    /**
     * Converts {@link beatmap} into a new beatmap instance for the target ruleset without mutating the source.
     * Clones metadata and control points and sorts break periods by start time before running {@link convertBeatmap}.
     */
    public convert(): Beatmap {
        const beatmap = this.beatmap.clone();
        beatmap.beatmapInfo = beatmap.beatmapInfo.clone();
        beatmap.controlPoints = beatmap.controlPoints.clone();
        beatmap.breaks = [...this.beatmap.breaks].sort(
            (a, b) => a.startTime - b.startTime
        );

        return this.convertBeatmap(beatmap);
    }

    /** Returns the target hit object constructor used to identify objects already native to this ruleset. */
    protected abstract getHitObjectType(): HitObjectCtor<T>

    /**
     * Populates a newly created target beatmap from a cloned source beatmap, converting all hit objects
     * and sorting them in ascending `startTime` order.
     *
     * @param beatmap - Working clone of the source beatmap.
     */
    protected convertBeatmap(beatmap: Beatmap): Beatmap<T> {
        const newBeatmap = this.createBeatmap();
        newBeatmap.beatmapInfo = beatmap.beatmapInfo;
        newBeatmap.difficulty = newBeatmap.beatmapInfo.difficulty.clone();
        newBeatmap.controlPoints = beatmap.controlPoints;
        newBeatmap.hitObjects = this._convertHitObjects(beatmap)
            .sort((a, b) => a.startTime - b.startTime);

        newBeatmap.breaks = beatmap.breaks;
        newBeatmap.audioLeadIn = beatmap.audioLeadIn;
        newBeatmap.stackLeniency = beatmap.stackLeniency;
        newBeatmap.specialStyle = beatmap.specialStyle;
        newBeatmap.letterboxInBreaks = beatmap.letterboxInBreaks;
        newBeatmap.widescreenStoryboard = beatmap.widescreenStoryboard;
        newBeatmap.epilepsyWarning = beatmap.epilepsyWarning;
        newBeatmap.samplesMatchPlaybackRate = beatmap.samplesMatchPlaybackRate;
        newBeatmap.bookmarks = [...beatmap.bookmarks];
        newBeatmap.distanceSpacing = beatmap.distanceSpacing;
        newBeatmap.gridSize = beatmap.gridSize;
        newBeatmap.timelineZoom = beatmap.timelineZoom;
        newBeatmap.countdown = beatmap.countdown;
        newBeatmap.countdownOffset = beatmap.countdownOffset;
        newBeatmap.sliderVelocityPresets = [...beatmap.sliderVelocityPresets];
        newBeatmap.version = beatmap.version;

        return newBeatmap;
    }

    /** Instantiates the empty beatmap container populated by {@link convertBeatmap}. */
    protected createBeatmap(): Beatmap<T> {
        return new Beatmap<T>();
    }

    /**
     * Converts a single non-native hit object into zero or more target hit objects.
     * Override in ruleset converters to define conversion rules; returns an empty array by default.
     *
     * @param _hitObject - Source hit object to convert.
     * @param _beatmap - Working clone of the source beatmap providing timing and difficulty context.
     */
    protected convertHitObjects(_hitObject: HitObject, _beatmap: Beatmap): T[] {
        return [];
    }

    /** Passes through hit objects already matching {@link getHitObjectType} and converts all others via {@link convertHitObjects}. */
    private _convertHitObjects(beatmap: Beatmap): T[] {
        const result: T[] = [];
        const hitObjectType = this.getHitObjectType();

        for (const h of beatmap.hitObjects) {
            if (h instanceof hitObjectType) {
                result.push(h);
                continue;
            }

            const converted = this.convertHitObjects(h, beatmap);

            for (const c of converted)
                result.push(c);
        }

        return result;
    }
}