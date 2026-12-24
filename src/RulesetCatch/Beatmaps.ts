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
import {isHasPathWithRepeats} from "../Interfaces/HitObjects/HasPathWithRepeats";
import {isHasSliderVelocity} from "../Interfaces/HitObjects/HasSliderVelocity";
import {isHasXPosition} from "../Interfaces/HitObjects/HasXPosition";
import {isHasYPosition} from "../Interfaces/HitObjects/HasYPosition";
import {Beatmap} from "../Parse/Beatmap";
import type {LegacyControlPointInfo} from "../Parse/Sections/ControlPointInfo";
import {BeatmapConverter, type HitObjectCtor} from "../Ruleset/BeatmapConverter";
import {BeatmapProcessor} from "../Ruleset/BeatmapProcessor";
import type {HitObject} from "../Ruleset/Objects/HitObject";
import {toF32, toInt} from "../Utils/ConvertNumber";
import {LegacyRandom} from "../Utils/LegacyRandom";
import {clamp} from "../Utils/MathUtils";
import {Catch} from "./Catch";
import {Banana, BananaShower} from "./Objects/BananaShower";
import {CatchHitObject} from "./Objects/CatchHitObject";
import {Droplet, TinyDroplet} from "./Objects/Droplet";
import {JuiceStream} from "./Objects/JuiceStream";
import {Fruit, PalpableCatchHitObject} from "./Objects/PalpableCatchHitObject";

/** Decoded or converted beatmap specialized for osu!catch hit objects. */
export class CatchBeatmap extends Beatmap<CatchHitObject> {
    /**
     * Collects all catchable {@link PalpableCatchHitObject} instances from both top-level hit objects
     * and their direct nested objects, sorted in ascending `startTime` order.
     *
     * @param hitObjects - Top-level hit objects to extract palpable objects from.
     */
    public static getPalpableObjects(hitObjects: HitObject[]): PalpableCatchHitObject[] {
        const palpables: PalpableCatchHitObject[] = []

        for (const hitObject of hitObjects) {
            if (hitObject instanceof PalpableCatchHitObject)
                palpables.push(hitObject)

            for (const nested of hitObject.nestedHitObjects) {
                if (nested instanceof PalpableCatchHitObject)
                    palpables.push(nested)
            }
        }

        return palpables.sort((a, b) => a.startTime - b.startTime)
    }

    /** Returns formatted summary counts of top-level {@link Fruit}, {@link JuiceStream}, and {@link BananaShower} objects. */
    public override getStatistics(): string[] {
        const fruits = this.hitObjects.filter(h => h instanceof Fruit).length;
        const juiceStreams = this.hitObjects.filter(h => h instanceof JuiceStream).length;
        const bananaShowers = this.hitObjects.filter(h => h instanceof BananaShower).length;

        return [`Fruits: ${fruits}`, `JuiceStreams: ${juiceStreams}`, `BananaShowers: ${bananaShowers}`];
    }
}

/** Converts generic or foreign-ruleset beatmaps into osu!catch {@link CatchBeatmap} instances. */
export class CatchBeatmapConverter extends BeatmapConverter<CatchHitObject> {
    /**
     * Initializes an osu!catch beatmap converter for the given source beatmap.
     *
     * @param beatmap - Source beatmap to convert.
     */
    constructor(beatmap: Beatmap) {
        super(beatmap);
    }

    /** Checks whether every hit object in {@link beatmap} exposes an X coordinate ({@link HasXPosition}). */
    public override canConvert(): boolean {
        return this.beatmap.hitObjects.every(h => isHasXPosition(h));
    }

    protected override getHitObjectType(): HitObjectCtor<CatchHitObject> {
        return CatchHitObject;
    }

    protected override createBeatmap(): Beatmap<CatchHitObject> {
        return new CatchBeatmap();
    }

    /**
     * Converts a source hit object into its osu!catch equivalent: pathed objects become {@link JuiceStream}
     * (applying legacy `< v8` tick distance scaling), duration-only objects become {@link BananaShower},
     * and all other objects become {@link Fruit}.
     *
     * @param hitObject - Source hit object to convert.
     * @param beatmap - Working clone of the source beatmap providing file format version and control points.
     */
    protected override convertHitObjects(hitObject: HitObject, beatmap: Beatmap): CatchHitObject[] {
        const objects: CatchHitObject[] = [];

        const positionX = isHasXPosition(hitObject) ? hitObject.x : 0;
        const positionY = isHasYPosition(hitObject) ? hitObject.y : CatchHitObject.default_legacy_convert_y;
        const newCombo = isHasCombo(hitObject) ? hitObject.newCombo : false;
        const comboOffset = isHasCombo(hitObject) ? hitObject.comboOffset : 0;

        if (isHasPathWithRepeats(hitObject)) {
            const sliderVelocityMultiplier = isHasSliderVelocity(hitObject)
                ? hitObject.sliderVelocityMultiplier
                : 1;

            const legacyCP = beatmap.controlPoints as LegacyControlPointInfo;
            const tickDistanceMultiplier = beatmap.version < 8
                ? 1 / legacyCP.difficultyPointAt(hitObject.startTime).sliderVelocity
                : 1;

            const juiceStream = new JuiceStream();
            juiceStream.startTime = hitObject.startTime;
            juiceStream.samples = hitObject.samples;
            juiceStream.path = hitObject.path;
            juiceStream.nodeSamples = hitObject.nodeSamples;
            juiceStream.repeatCount = hitObject.repeatCount;
            juiceStream.x = positionX;
            juiceStream.newCombo = newCombo;
            juiceStream.comboOffset = comboOffset;
            juiceStream.legacyConvertedY = positionY;
            juiceStream.tickDistanceMultiplier = tickDistanceMultiplier;
            juiceStream.sliderVelocityMultiplier = sliderVelocityMultiplier;

            objects.push(juiceStream);
        } else if (isHasDuration(hitObject)) {
            const bananaShower = new BananaShower();
            bananaShower.startTime = hitObject.startTime;
            bananaShower.samples = hitObject.samples;
            bananaShower.duration = hitObject.duration;
            bananaShower.newCombo = newCombo;
            bananaShower.comboOffset = comboOffset;

            objects.push(bananaShower);
        } else {
            const fruit = new Fruit();
            fruit.startTime = hitObject.startTime;
            fruit.samples = hitObject.samples;
            fruit.newCombo = newCombo;
            fruit.comboOffset = comboOffset;
            fruit.x = positionX;
            fruit.legacyConvertedY = positionY;

            objects.push(fruit);
        }

        return objects;
    }
}

/** Runs osu!catch pre- and post-processing passes, including combo assignment, RNG-driven horizontal offsets, and hyperdash calculation. */
export class CatchBeatmapProcessor extends BeatmapProcessor {
    /** Fixed seed (`1337`) passed to {@link LegacyRandom} when generating banana, tiny droplet, and Hard Rock horizontal offsets. */
    public static readonly rng_seed = 1337;

    /** Enables Hard Rock horizontal randomization and displacement for {@link Fruit} objects during {@link applyPositionOffsets}. */
    public hardRockOffsets: boolean = false;

    /**
     * Initializes an osu!catch beatmap processor.
     *
     * @param beatmap - Converted osu!catch beatmap to process in place.
     */
    constructor(beatmap: Beatmap) {
        super(beatmap);
    }

    /**
     * Forces a new combo on the first non-{@link BananaShower} object and immediately after every
     * {@link BananaShower}, then computes combo indices via {@link BeatmapProcessor.preProcess}.
     */
    public override preProcess() {
        let lastObject: HasComboInformation | undefined;

        for (const hitObject of this.beatmap.hitObjects.filter(h => isHasComboInformation(h))) {
            if (
                !(hitObject instanceof BananaShower)
                && (lastObject === undefined || lastObject instanceof BananaShower)
            )
                hitObject.newCombo = true;

            lastObject = hitObject;
        }

        super.preProcess();
    }

    /**
     * Applies horizontal offsets and hyperdash targets via {@link applyPositionOffsets}, assigns
     * sequential `indexInBeatmap` values to top-level and nested objects, and propagates `lastInCombo`
     * to each combo-ending object's final nested object.
     */
    public override postProcess() {
        super.postProcess();
        this.applyPositionOffsets();

        let index = 0;
        for (const hitObject of this.beatmap.hitObjects.filter(h => h instanceof CatchHitObject)) {
            hitObject.indexInBeatmap = index;

            for (const nested of hitObject.nestedHitObjects.filter(h => h instanceof CatchHitObject))
                nested.indexInBeatmap = index;

            const lastNested = hitObject.nestedHitObjects.at(-1);
            if (hitObject.lastInCombo && isHasComboInformation(lastNested))
                lastNested.lastInCombo = true;

            index++;
        }
    }

    /**
     * Deterministically assigns horizontal offsets for Hard Rock fruits, {@link BananaShower} bananas,
     * and {@link JuiceStream} tiny droplets using {@link LegacyRandom} seeded with {@link rng_seed},
     * advancing the RNG on regular droplets and bananas to match osu!stable's random sequence,
     * then recomputes hyperdash state.
     */
    public applyPositionOffsets(): void {
        const rng = new LegacyRandom(CatchBeatmapProcessor.rng_seed);

        let lastPosition: number | undefined;
        let lastStartTime = 0;

        for (const hitObject of this.beatmap.hitObjects.filter(h => h instanceof CatchHitObject)) {
            hitObject.xOffset = 0;

            if (hitObject instanceof Fruit) {
                if (this.hardRockOffsets)
                    ({lastPosition, lastStartTime} = this.applyHardRockOffset(
                        hitObject, rng, lastStartTime, lastPosition
                    ));
            } else if (hitObject.isBananaShower) {
                for (const banana of hitObject.nestedHitObjects.filter(n => n instanceof Banana)) {
                    banana.xOffset = rng.nextNumber() * Catch.width;
                    rng.next();
                    rng.next();
                    rng.next();
                }
            } else if (hitObject instanceof JuiceStream) {
                lastPosition = toF32(hitObject.originalX + hitObject.path.controlPoints.at(-1)!.position.x);
                lastStartTime = hitObject.startTime;

                for (const nested of hitObject.nestedHitObjects.filter(h => h instanceof CatchHitObject)) {
                    nested.xOffset = 0;

                    if (nested instanceof TinyDroplet)
                        nested.xOffset = clamp(
                            rng.next(-20, 20),
                            -nested.originalX,
                            Catch.width - nested.originalX
                        );

                    else if (nested instanceof Droplet)
                        rng.next();
                }
            }
        }

        this.initialiseHyperDash();
    }

    /**
     * Computes osu!catch's legacy Hard Rock horizontal offset for a single {@link Fruit} based on
     * its `float32` distance and truncated integer time delta from the previous tracked object,
     * returning the updated tracking position and start time.
     */
    private applyHardRockOffset(
        hitObject: CatchHitObject, rng: LegacyRandom, lastStartTime: number, lastPosition?: number
    ): { lastPosition: number | undefined, lastStartTime: number } {
        const startTime = hitObject.startTime;
        let offsetPosition = hitObject.originalX;

        if (lastPosition === undefined || lastPosition === 0) {
            return {lastPosition: offsetPosition, lastStartTime: startTime};
        }

        const positionDiff = toF32(offsetPosition - lastPosition);
        const timeDiff = toInt(startTime - lastStartTime);

        if (timeDiff > 1000) {
            return {lastPosition: offsetPosition, lastStartTime: startTime};
        }

        if (positionDiff === 0) {
            offsetPosition = this.applyRandomOffset(offsetPosition, timeDiff / 4, rng);
            hitObject.xOffset = offsetPosition - hitObject.originalX;
            return {lastPosition, lastStartTime};
        }

        if (Math.abs(positionDiff) < toInt(timeDiff / 3))
            offsetPosition = this.applyOffset(offsetPosition, positionDiff);

        hitObject.xOffset = offsetPosition - hitObject.originalX;
        return {lastPosition: offsetPosition, lastStartTime: startTime};
    }

    /**
     * Shifts `position` left or right by a random `float32` distance up to `min(20, maxOffset)`,
     * flipping direction if the chosen move would leave `[0, Catch.width]`.
     */
    private applyRandomOffset(position: number, maxOffset: number, rng: LegacyRandom): number {
        const right = rng.nextBoolean();
        const rand = Math.min(20, toF32(rng.next(0, Math.max(0, maxOffset))));

        if (right) {
            if (toF32(position + rand) <= Catch.width)
                position = toF32(position + rand);
            else
                position = toF32(position - rand);
        } else {
            if (toF32(position - rand) >= 0)
                position = toF32(position - rand);
            else
                position = toF32(position + rand);
        }

        return position;
    }

    /**
     * Shifts `position` by `amount` in `float32` precision only when the result stays strictly
     * inside `(0, Catch.width)`.
     */
    private applyOffset(position: number, amount: number): number {
        if (amount > 0) {
            if (toF32(position + amount) < Catch.width)
                position = toF32(position + amount);
        } else {
            if (toF32(position + amount) > 0)
                position = toF32(position + amount);
        }

        return position;
    }

    /**
     * Identifies hyperdash pairs and remaining {@link PalpableCatchHitObject.distanceToHyperDash} across
     * all fruits and regular droplets. Accounts for osu!stable's `float32` quarter-frame grace period
     * (`1000 / 60 / 4` ms), truncated integer start times, and carried-over catcher-edge excess across
     * consecutive same-direction movements.
     */
    private initialiseHyperDash(): void {
        const palpableObjects = CatchBeatmap.getPalpableObjects(this.beatmap.hitObjects)
            .filter(
                h => h instanceof Fruit || (h instanceof Droplet && !(h instanceof TinyDroplet))
            );
        const quarterFrame = toF32(toF32(1000 / 60) / 4);

        let halfCatcherWidth = toF32(Catch.calculateCatchWidth(this.beatmap.difficulty) / 2);
        halfCatcherWidth /= Catch.allowed_catch_range;

        let lastDirection = 0;
        let lastExcess = halfCatcherWidth;

        for (let i = 0; i < palpableObjects.length - 1; i++) {
            const current = palpableObjects[i];
            current.hyperDashTarget = undefined;
            current.distanceToHyperDash = 0;

            const next = palpableObjects[i + 1];
            const direction = next.effectiveX > current.effectiveX ? 1 : -1;
            const timeToNext = toF32((toInt(next.startTime) - toInt(current.startTime)) - quarterFrame);
            const distanceToNext = Math.abs(toF32(next.effectiveX - current.effectiveX)) -
                (lastDirection === direction ? lastExcess : halfCatcherWidth);

            const distanceToHyper = toF32(timeToNext * Catch.base_dash_speed - distanceToNext);

            if (distanceToHyper < 0) {
                current.hyperDashTarget = next;
                lastExcess = halfCatcherWidth;
            } else {
                current.distanceToHyperDash = distanceToHyper;
                lastExcess = clamp(distanceToHyper, 0, halfCatcherWidth);
            }

            lastDirection = direction;
        }
    }
}