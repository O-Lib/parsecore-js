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

import {HitType} from "../../../Enums/HitType";
import type {HasInterval} from "../../../Interfaces/HitObjects/HasInterval";
import type {ControlPointInfo} from "../../../Parse/Sections/ControlPointInfo";
import {DifficultyHitObject} from "../../../Ruleset/Difficulty/DifficultyHitObject";
import type {HitObject} from "../../../Ruleset/Objects/HitObject";
import {Hit} from "../../Objects/Hit";
import {TaikoColourData} from "./Colour/TaikoColourData";
import {TaikoRhythmData} from "./Rhythm/TaikoRhythmData";

/**
 * osu!taiko-specific {@link DifficultyHitObject} tracking same-color and note-only neighbor lists,
 * preprocessed color and rhythm metadata, and effective scroll speed.
 */
export class TaikoDifficultyHitObject extends DifficultyHitObject implements HasInterval {
    private readonly monoDifficultyHitObjects?: readonly TaikoDifficultyHitObject[];

    /** Zero-based index of this object within its same-color list (center or rim hits), or `0` for non-{@link Hit} objects. */
    public readonly monoIndex: number = 0;
    /** Zero-based index of this object within the note-only ({@link Hit}) list, or `0` for non-{@link Hit} objects. */
    public readonly noteIndex: number = 0;
    /** Rhythm ratio and rhythm/pattern grouping metadata for this object. */
    public readonly rhythmData: TaikoRhythmData;
    /** Color-streak and repeating-pattern metadata for this object. */
    public readonly colourData: TaikoColourData;
    /** Effective scroll speed in BPM at this object's start time (`timingPoint.bpm * globalSliderVelocity * effectPoint.scrollSpeed * clockRate`). */
    public effectiveBPM: number;

    /**
     * Wraps a taiko hit object for difficulty evaluation, registering {@link Hit} instances in
     * `centreHitObjects` or `rimHitObjects` and `noteDifficultyHitObjects`, initializing
     * {@link colourData} and {@link rhythmData}, and computing {@link effectiveBPM}.
     *
     * @param hitObject - Underlying hit object represented by this wrapper.
     * @param lastObject - Preceding hit object used to compute `deltaTime`.
     * @param clockRate - Playback speed multiplier from active mods.
     * @param difficultyObjects - Full ordered list of taiko difficulty hit objects.
     * @param index - Zero-based position of this wrapper within `difficultyObjects`.
     * @param centreHitObjects - Shared list collecting center (don) difficulty hit objects.
     * @param rimHitObjects - Shared list collecting rim (kat) difficulty hit objects.
     * @param noteDifficultyHitObjects - Shared list collecting all {@link Hit} (center and rim) difficulty hit objects.
     * @param controlPointInfo - Beatmap timing and effect control points used to derive {@link effectiveBPM}.
     * @param globalSliderVelocity - Beatmap base slider velocity multiplier (`difficulty.sliderMultiplier`).
     */
    constructor(
        hitObject: HitObject, lastObject: HitObject, clockRate: number, difficultyObjects: DifficultyHitObject[],
        index: number,
        centreHitObjects: TaikoDifficultyHitObject[],
        rimHitObjects: TaikoDifficultyHitObject[],
        private readonly noteDifficultyHitObjects: TaikoDifficultyHitObject[],
        controlPointInfo: ControlPointInfo,
        globalSliderVelocity: number
    ) {
        super(hitObject, lastObject, clockRate, difficultyObjects, index);
        this.colourData = new TaikoColourData();
        this.rhythmData = new TaikoRhythmData(this);

        if (hitObject instanceof Hit) {
            switch (hitObject.type) {
                case HitType.Centre:
                    this.monoIndex = centreHitObjects.length;
                    centreHitObjects.push(this);
                    this.monoDifficultyHitObjects = centreHitObjects;

                    break;

                case HitType.Rim:
                    this.monoIndex = rimHitObjects.length;
                    rimHitObjects.push(this);
                    this.monoDifficultyHitObjects = rimHitObjects;

                    break;
            }

            this.noteIndex = noteDifficultyHitObjects.length;
            noteDifficultyHitObjects.push(this);
        }

        const normalisedStartTime = this.startTime * clockRate;
        const currentControlPoint = controlPointInfo.timingPointAt(normalisedStartTime);

        const activeEffectControlPoint = controlPointInfo.effectPointAt(normalisedStartTime);
        const currentSliderVelocity = globalSliderVelocity * activeEffectControlPoint.scrollSpeed * clockRate;

        this.effectiveBPM = currentControlPoint.bpm * currentSliderVelocity;
    }

    /** Time interval since the previous object in milliseconds, returning `deltaTime` to satisfy {@link HasInterval}. */
    public get interval(): number {
        return this.deltaTime;
    }

    /**
     * Returns an earlier hit object of the same drum color, or `undefined` if out of bounds or not a {@link Hit}.
     *
     * @param backwardsIndex - Number of intervening same-color objects to skip (`0` returns the immediate same-color predecessor).
     */
    public previousMono(backwardsIndex: number): TaikoDifficultyHitObject | undefined {
        const index = this.monoIndex - (backwardsIndex + 1);

        if (this.monoDifficultyHitObjects === undefined || index < 0)
            return undefined;

        return this.monoDifficultyHitObjects[index] ?? undefined;
    }

    /**
     * Returns a later hit object of the same drum color, or `undefined` if out of bounds or not a {@link Hit}.
     *
     * @param forwardsIndex - Number of intervening same-color objects to skip (`0` returns the immediate same-color successor).
     */
    public nextMono(forwardsIndex: number): TaikoDifficultyHitObject | undefined {
        const index = this.monoIndex + (forwardsIndex + 1);

        if (this.monoDifficultyHitObjects === undefined || index < 0)
            return undefined;

        return this.monoDifficultyHitObjects[index] ?? undefined;
    }

    /**
     * Returns an earlier {@link Hit} note regardless of color, or `undefined` if out of bounds.
     *
     * @param backwardsIndex - Number of intervening notes to skip (`0` returns the immediate preceding note).
     */
    public previousNote(backwardsIndex: number): TaikoDifficultyHitObject | undefined {
        const index = this.noteIndex - (backwardsIndex + 1);

        return index >= 0 ? this.noteDifficultyHitObjects[index] : undefined;
    }

    /**
     * Returns a later {@link Hit} note regardless of color, or `undefined` if out of bounds.
     *
     * @param forwardsIndex - Number of intervening notes to skip (`0` returns the immediate following note).
     */
    public nextNote(forwardsIndex: number): TaikoDifficultyHitObject | undefined {
        const index = this.noteIndex + (forwardsIndex + 1);

        return index >= 0 ? this.noteDifficultyHitObjects[index] : undefined;
    }
}