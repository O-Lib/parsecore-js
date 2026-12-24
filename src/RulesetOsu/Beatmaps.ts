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

import {isHasCombo} from "../Interfaces/HitObjects/HasCombo";
import {type HasComboInformation, isHasComboInformation} from "../Interfaces/HitObjects/HasComboInformation";
import {isHasDuration} from "../Interfaces/HitObjects/HasDuration";
import {isHasGenerateTicks} from "../Interfaces/HitObjects/HasGenerateTicks";
import {isHasPathWithRepeats} from "../Interfaces/HitObjects/HasPathWithRepeats";
import {isHasPosition} from "../Interfaces/HitObjects/HasPosition";
import {isHasSliderVelocity} from "../Interfaces/HitObjects/HasSliderVelocity";
import {Beatmap} from "../Parse/Beatmap";
import type {LegacyControlPointInfo} from "../Parse/Sections/ControlPointInfo";
import {BeatmapConverter, type HitObjectCtor} from "../Ruleset/BeatmapConverter";
import {BeatmapProcessor} from "../Ruleset/BeatmapProcessor";
import type {HitObject} from "../Ruleset/Objects/HitObject";
import {toF32, toInt} from "../Utils/ConvertNumber";
import {Vector2} from "../Utils/Vector2";
import {HitCircle, OsuHitObject} from "./Objects/OsuHitObject";
import {Slider} from "./Objects/Slider";
import {Spinner} from "./Objects/Spinner";
import {Osu} from "./Osu";

/** Decoded osu!standard beatmap containing {@link OsuHitObject} instances. */
export class OsuBeatmap extends Beatmap<OsuHitObject> {
    /** Returns human-readable summary strings counting hit circles, sliders, and spinners in this beatmap. */
    public override getStatistics(): string[] {
        const circles = this.hitObjects.filter(c => c instanceof HitCircle).length;
        const sliders = this.hitObjects.filter(s => s instanceof Slider).length;
        const spinners = this.hitObjects.filter(s => s instanceof Spinner).length;

        return [
            `Circles: ${circles}`,
            `Sliders: ${sliders}`,
            `Spinners: ${spinners}`
        ];
    }
}

/** Converts generic or foreign-ruleset beatmaps into osu!standard hit circles, sliders, and spinners. */
export class OsuBeatmapConverter extends BeatmapConverter<OsuHitObject> {
    /**
     * Initializes an osu!standard beatmap converter for the given source beatmap.
     *
     * @param beatmap - Source beatmap to convert.
     */
    constructor(beatmap: Beatmap) {
        super(beatmap);
    }

    /** Returns `true` when every hit object in {@link beatmap} exposes a 2D position ({@link isHasPosition}). */
    public override canConvert(): boolean {
        return this.beatmap.hitObjects.every(h => isHasPosition(h));
    }

    protected getHitObjectType(): HitObjectCtor<OsuHitObject> {
        return OsuHitObject;
    }

    /**
     * Converts a non-native hit object into an osu!standard {@link Slider}, {@link Spinner}, or {@link HitCircle}.
     * Adjusts slider tick distance multiplier for beatmap versions below 8 and centers unpositioned spinners on the playfield.
     *
     * @param hitObject - Source hit object to convert.
     * @param beatmap - Working clone of the source beatmap providing control points and format version.
     */
    protected override convertHitObjects(hitObject: HitObject, beatmap: Beatmap): OsuHitObject[] {
        const hitObjects: OsuHitObject[] = [];
        const legacyCP = beatmap.controlPoints as LegacyControlPointInfo;

        const position = isHasPosition(hitObject) ? hitObject.position : undefined;
        const newCombo = isHasCombo(hitObject) ? hitObject.newCombo : false;
        const comboOffset = isHasCombo(hitObject) ? hitObject.comboOffset : 0;
        const sliderVelocityMultiplier = isHasSliderVelocity(hitObject)
            ? hitObject.sliderVelocityMultiplier
            : 1;

        const generateTicks = isHasGenerateTicks(hitObject) ? hitObject.generateTicks : true;
        const tickDistanceMultiplier = beatmap.version < 8
            ? 1 / legacyCP.difficultyPointAt(hitObject.startTime).sliderVelocity
            : 1;

        if (isHasPathWithRepeats(hitObject)) {
            const slider = new Slider();
            slider.startTime = hitObject.startTime;
            slider.samples = hitObject.samples;
            slider.path = hitObject.path;
            slider.nodeSamples = hitObject.nodeSamples;
            slider.repeatCount = hitObject.repeatCount;
            slider.position = position ?? Vector2.zero;
            slider.newCombo = newCombo;
            slider.comboOffset = comboOffset;
            slider.tickDistanceMultiplier = tickDistanceMultiplier;
            slider.generateTicks = generateTicks;
            slider.sliderVelocityMultiplier = sliderVelocityMultiplier;

            hitObjects.push(slider);
        } else if (isHasDuration(hitObject)) {
            const spinner = new Spinner();
            spinner.startTime = hitObject.startTime;
            spinner.samples = hitObject.samples;
            spinner.endTime = hitObject.endTime;
            spinner.position = position ?? Osu.BASE_SIZE.divide(2);
            spinner.newCombo = newCombo;
            spinner.comboOffset = comboOffset;

            hitObjects.push(spinner);
        } else {
            const hitCircle = new HitCircle();
            hitCircle.startTime = hitObject.startTime;
            hitCircle.samples = hitObject.samples;
            hitCircle.position = position ?? Vector2.zero;
            hitCircle.newCombo = newCombo;
            hitCircle.comboOffset = comboOffset;

            hitObjects.push(hitCircle);
        }

        return hitObjects;
    }

    protected override createBeatmap(): Beatmap<OsuHitObject> {
        return new OsuBeatmap();
    }
}

/** Post-conversion processor for osu!standard beatmaps that normalizes combo starts around spinners and applies object stacking. */
export class OsuBeatmapProcessor extends BeatmapProcessor {
    /** Maximum distance in osu!pixels between object positions for them to be considered stacked. */
    public readonly stack_distance = 3;

    /**
     * Initializes an osu!standard beatmap processor.
     *
     * @param beatmap - Converted beatmap to process in place.
     */
    constructor(beatmap: Beatmap) {
        super(beatmap);
    }

    /** Forces {@link OsuHitObject.newCombo} on the first non-spinner object and any non-spinner immediately following a {@link Spinner}, then updates combo indices. */
    public override preProcess() {
        let lastObject: HasComboInformation | undefined;

        for (const hitObject of this.beatmap.hitObjects.filter(h => isHasComboInformation(h))) {
            if (!(hitObject instanceof Spinner) && (lastObject === undefined || lastObject instanceof Spinner))
                hitObject.newCombo = true;

            lastObject = hitObject;
        }

        super.preProcess();
    }

    /** Runs base post-processing and then computes osu!standard stack heights via {@link applyStacking}. */
    public override postProcess() {
        super.postProcess();
        this.applyStacking(this.beatmap);
    }

    /**
     * Resets and recalculates {@link OsuHitObject.stackHeight} across all osu!standard hit objects in `beatmap`.
     * Uses modern stacking rules for beatmap version 6 and above, and legacy stacking rules for older versions.
     *
     * @param beatmap - Beatmap whose hit objects will be stacked in place.
     */
    public applyStacking(beatmap: Beatmap): void {
        const hitObjects = beatmap.hitObjects.filter(h => h instanceof OsuHitObject);

        if (hitObjects.length > 0) {
            for (const hitObject of hitObjects)
                hitObject.stackHeight = 0;

            if (beatmap.version >= 6)
                this._applyStacking(beatmap, hitObjects, 0, hitObjects.length - 1);
            else
                this.applyLegacyStacking(beatmap, hitObjects);
        }
    }

    /**
     * Applies modern (format version 6+) backward-pass stacking over a slice of hit objects,
     * extending the search window to resolve chains involving hit circles and slider tails.
     *
     * @param beatmap - Beatmap providing {@link Beatmap.stackLeniency}.
     * @param hitObjects - Ordered osu!standard hit objects to update in place.
     * @param startIndex - Inclusive starting index of the range to stack.
     * @param endIndex - Inclusive ending index of the range to stack.
     * @throws RangeError If `startIndex` or `endIndex` is negative, or if `startIndex > endIndex`.
     */
    private _applyStacking(beatmap: Beatmap, hitObjects: OsuHitObject[], startIndex: number, endIndex: number): void {
        if (startIndex > endIndex)
            throw new RangeError("The startIndex cannot be greater than endIndex.");

        if (startIndex < 0)
            throw new RangeError("The startIndex cannot be negative number.");

        if (endIndex < 0)
            throw new RangeError("The endIndex cannot be negative number.");

        let extendedEndIndex = endIndex;

        if (endIndex < hitObjects.length - 1) {
            for (let i = endIndex; i >= startIndex; i--) {
                let stackBaseIndex = i;

                for (let n = stackBaseIndex + 1; n < hitObjects.length; n++) {
                    const stackBaseObject = hitObjects[stackBaseIndex];
                    if (stackBaseObject instanceof Spinner)
                        break;

                    const objectN = hitObjects[n];
                    if (objectN instanceof Spinner)
                        continue;

                    const endTime = stackBaseObject.getEndTime();
                    const stackThreshold = this.calculateStackThreshold(beatmap, objectN);

                    if (objectN.startTime - endTime > stackThreshold)
                        break;

                    if (
                        stackBaseObject.position.distance(objectN.position) < this.stack_distance
                        || (
                            stackBaseObject instanceof Slider
                            && stackBaseObject.endPosition.distance(objectN.position) < this.stack_distance
                        )
                    ) {
                        stackBaseIndex = n;
                        objectN.stackHeight = 0;
                    }
                }

                if (stackBaseIndex > extendedEndIndex) {
                    extendedEndIndex = stackBaseIndex;
                    if (extendedEndIndex === hitObjects.length - 1)
                        break;
                }
            }
        }

        let extendedStartIndex = startIndex;

        for (let i = extendedEndIndex; i > startIndex; i--) {
            let n = i;
            let objectI = hitObjects[i];

            if (objectI.stackHeight !== 0 || objectI instanceof Spinner)
                continue;

            const stackThreshold = this.calculateStackThreshold(beatmap, objectI);

            if (objectI instanceof HitCircle) {
                while (--n >= 0) {
                    const objectN = hitObjects[n];
                    if (objectN instanceof Spinner)
                        continue;

                    const endTime = objectN.getEndTime();

                    if (toInt(objectI.startTime) - toInt(endTime) > stackThreshold)
                        break;

                    if (n < extendedStartIndex) {
                        objectN.stackHeight = 0;
                        extendedStartIndex = n;
                    }

                    if (
                        objectN instanceof Slider
                        && objectN.endPosition.distance(objectI.position) < this.stack_distance
                    ) {
                        const offset = objectI.stackHeight - objectN.stackHeight + 1;

                        for (let j = n + 1; j <= i; j++) {
                            const objectJ = hitObjects[j];

                            if (objectN.endPosition.distance(objectJ.position) < this.stack_distance)
                                objectJ.stackHeight -= offset;
                        }
                        break;
                    }

                    if (objectN.position.distance(objectI.position) < this.stack_distance) {
                        objectN.stackHeight = objectI.stackHeight + 1;
                        objectI = objectN;
                    }
                }
            } else if (objectI instanceof Slider) {
                while (--n >= startIndex) {
                    const objectN = hitObjects[n];
                    if (objectN instanceof Spinner)
                        continue;

                    if (objectI.startTime - objectN.startTime > stackThreshold)
                        break;

                    if (objectN.endPosition.distance(objectI.position) < this.stack_distance) {
                        objectN.stackHeight = objectI.stackHeight + 1;
                        objectI = objectN;
                    }
                }
            }
        }
    }

    /**
     * Applies legacy (format version < 6) forward-pass stacking to match older osu! beatmaps,
     * incrementing stack heights for overlapping starts and decrementing them for objects stacked on slider ends.
     *
     * @param beatmap - Beatmap providing {@link Beatmap.stackLeniency}.
     * @param hitObjects - Ordered osu!standard hit objects to update in place.
     */
    private applyLegacyStacking(beatmap: Beatmap, hitObjects: OsuHitObject[]): void {
        for (let i = 0; i < hitObjects.length; i++) {
            const currentHitObject = hitObjects[i];

            if (currentHitObject.stackHeight !== 0 && !(currentHitObject instanceof Slider))
                continue;

            let startTime = currentHitObject.getEndTime();
            let sliderStack = 0;

            for (let j = i + 1; j < hitObjects.length; j++) {
                const stackThreshold = this.calculateStackThreshold(beatmap, hitObjects[i]);

                if (hitObjects[j].startTime - stackThreshold > startTime)
                    break;

                const vector2 = currentHitObject instanceof Slider
                    ? currentHitObject.position.add(currentHitObject.path.positionAt(1))
                    : currentHitObject.position;

                if (hitObjects[j].position.distance(currentHitObject.position) < this.stack_distance) {
                    currentHitObject.stackHeight++;
                    startTime = hitObjects[j].startTime;
                } else if (hitObjects[j].position.distance(vector2) < this.stack_distance) {
                    sliderStack++;
                    hitObjects[j].stackHeight -= sliderStack;
                    startTime = hitObjects[j].startTime;
                }
            }
        }
    }

    /** Computes the maximum time gap in milliseconds within which nearby objects stack, using integer-truncated preempt and 32-bit float multiplication. */
    private calculateStackThreshold(beatmap: Beatmap, hitObject: OsuHitObject): number {
        return toF32(toInt(hitObject.timePreempt) * toF32(beatmap.stackLeniency));
    }
}