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

import {isHasDuration} from "../Interfaces/HitObjects/HasDuration";
import {type HasPath, isHasPath} from "../Interfaces/HitObjects/HasPath";
import {isHasPathWithRepeats} from "../Interfaces/HitObjects/HasPathWithRepeats";
import {isHasRepeats, spanCount} from "../Interfaces/HitObjects/HasRepeats";
import {isHasSliderVelocity} from "../Interfaces/HitObjects/HasSliderVelocity";
import {Beatmap} from "../Parse/Beatmap";
import {BeatmapDifficulty} from "../Parse/Sections/BeatmapDifficulty";
import {EffectControlPoint} from "../Parse/Sections/ControlPoints/EffectControlPoint";
import {BeatmapConverter, type HitObjectCtor} from "../Ruleset/BeatmapConverter";
import type {HitObject} from "../Ruleset/Objects/HitObject";
import type {Ruleset} from "../Ruleset/Ruleset";
import {toF32, toInt} from "../Utils/ConvertNumber";
import {almostEquals} from "../Utils/Precision";
import {RulesetExtensions} from "../Utils/RulesetExtensions";
import {DrumRoll} from "./Objects/DrumRoll";
import {Hit} from "./Objects/Hit";
import {Swell} from "./Objects/Swell";
import {TaikoHitObject} from "./Objects/TaikoHitObject";
import {TaikoStrongableHitObject} from "./Objects/TaikoStrongableHitObject";
import {Taiko} from "./Taiko";

/** Beatmap containing converted osu!taiko hit objects. */
export class TaikoBeatmap extends Beatmap<TaikoHitObject> {
    /** Returns formatted counts of hits, drum rolls, and swells in this beatmap. */
    public override getStatistics(): string[] {
        const hits = this.hitObjects.filter(h => h instanceof Hit).length;
        const drumRolls = this.hitObjects.filter(h => h instanceof DrumRoll).length;
        const swells = this.hitObjects.filter(h => h instanceof Swell).length;

        return [`Hits: ${hits}`, `DrumRolls: ${drumRolls}`, `Swells: ${swells}`];
    }
}

/** Converts generic or foreign-ruleset beatmaps into osu!taiko beatmaps. */
export class TaikoBeatmapConverter extends BeatmapConverter<TaikoHitObject> {
    private readonly swell_multiplier = toF32(1.65);
    private readonly osu_base_scoring_distance = 100;
    /** Legacy osu!taiko scroll-velocity multiplier (`1.4` as a 32-bit float) applied to converted sliders and drum rolls. */
    public static readonly velocity_multiplier = toF32(1.4);

    private readonly isForCurrentRuleset: boolean;

    /**
     * Initializes an osu!taiko beatmap converter for the given source beatmap.
     *
     * @param beatmap - Source beatmap to convert.
     * @param ruleset - Target osu!taiko ruleset instance used to detect whether the beatmap is already native to taiko.
     */
    constructor(beatmap: Beatmap, ruleset: Ruleset = new Taiko()) {
        super(beatmap);
        this.isForCurrentRuleset = beatmap.beatmapInfo.ruleset.equals(ruleset.rulesetInfo);
    }

    /** Always returns `true`, as any beatmap can be converted to osu!taiko. */
    public override canConvert(): boolean {
        return true;
    }

    protected override getHitObjectType(): HitObjectCtor<TaikoHitObject> {
        return TaikoHitObject;
    }

    /**
     * Converts the beatmap and applies ruleset-specific post-conversion adjustments:
     * for osu!standard converts (`ID === 0`), emits {@link EffectControlPoint} scroll-speed changes from per-object
     * slider velocity multipliers; for osu!mania converts (`ID === 3`), collapses simultaneous notes into a single
     * object and marks chords as strong when the retained object is a {@link TaikoStrongableHitObject}.
     *
     * @param beatmap - Working clone of the source beatmap.
     */
    protected override convertBeatmap(beatmap: Beatmap): Beatmap<TaikoHitObject> {
        const converted = super.convertBeatmap(beatmap);

        if (beatmap.beatmapInfo.ruleset.ID === 0) {
            let lastScrollSpeed = 1;

            for (const hitObject of beatmap.hitObjects) {
                if (!isHasSliderVelocity(hitObject))
                    continue;

                const nextScrollSpeed = hitObject.sliderVelocityMultiplier;
                const currentEffectPoint = converted.controlPoints.effectPointAt(hitObject.startTime);

                if (!almostEquals(lastScrollSpeed, nextScrollSpeed, Number.MIN_VALUE)) {
                    const effectPoint = new EffectControlPoint();
                    effectPoint.kiaiMode = currentEffectPoint.kiaiMode;
                    effectPoint.scrollSpeed = lastScrollSpeed = nextScrollSpeed;

                    converted.controlPoints.add(hitObject.startTime, effectPoint);
                }
            }
        }

        if (beatmap.beatmapInfo.ruleset.ID === 3)
            converted.hitObjects = [...Map.groupBy(converted.hitObjects, h => h.startTime).values()]
                .map(group => {
                    const first = group[0];

                    if (group.length > 1 && first instanceof TaikoStrongableHitObject)
                        first.isStrong = true;

                    return first;
                });

        return converted;
    }

    /**
     * Converts a single non-native hit object into osu!taiko objects:
     * path-based objects become either a sequence of {@link Hit} notes (for short foreign sliders) or a {@link DrumRoll},
     * duration-based objects become a {@link Swell} with OD-scaled {@link Swell.requiredHits},
     * and all other objects become a single {@link Hit}.
     *
     * @param hitObject - Source hit object to convert.
     * @param beatmap - Working clone of the source beatmap providing timing and difficulty context.
     */
    protected override convertHitObjects(hitObject: HitObject, beatmap: Beatmap): TaikoHitObject[] {
        const hitObjects: TaikoHitObject[] = [];
        const samples = hitObject.samples;

        if (isHasPath(hitObject)) {
            const {shouldConvert, taikoDuration, tickSpacing} = this.shouldConvertSliderToHits(hitObject, beatmap);

            if (shouldConvert) {
                const allSamples = isHasPathWithRepeats(hitObject) ? hitObject.nodeSamples : [samples];
                let i = 0;

                for (
                    let j = hitObject.startTime;
                    j <= hitObject.startTime + taikoDuration + tickSpacing / 8;
                    j += tickSpacing
                ) {
                    const currentSamples = allSamples[i];
                    const hit = new Hit();
                    hit.startTime = j;
                    hit.samples = currentSamples;

                    hitObjects.push(hit);
                    i = (i + 1) % allSamples.length;

                    if (almostEquals(0, tickSpacing))
                        break;
                }
            } else {
                const drumRoll = new DrumRoll();
                drumRoll.startTime = hitObject.startTime;
                drumRoll.samples = samples;
                drumRoll.duration = taikoDuration;

                hitObjects.push(drumRoll);
            }
        } else if (isHasDuration(hitObject)) {
            const hitMultiplier = this.requiredSwellHitsPerSecond(beatmap.difficulty.overallDifficulty);

            const swell = new Swell();
            swell.startTime = hitObject.startTime;
            swell.samples = samples;
            swell.duration = hitObject.duration;
            swell.requiredHits = toInt(Math.max(1, hitObject.duration / 1000 * hitMultiplier));

            hitObjects.push(swell);
        } else {
            const hit = new Hit();
            hit.startTime = hitObject.startTime;
            hit.samples = samples;

            hitObjects.push(hit);
        }

        return hitObjects;
    }

    protected override createBeatmap(): Beatmap<TaikoHitObject> {
        return new TaikoBeatmap();
    }

    /**
     * Computes the required swell hit rate in hits per second from overall difficulty,
     * interpolating `3` / `5` / `7.5` across OD `0` / `5` / `10` and scaling by `1.65` (`float32`).
     *
     * @param overallDifficulty - Beatmap overall difficulty value.
     */
    protected requiredSwellHitsPerSecond(overallDifficulty: number): number {
        return BeatmapDifficulty.difficultyRange(overallDifficulty, 3, 5, 7.5) * this.swell_multiplier;
    }

    /**
     * Computes the converted taiko duration (truncated to a 32-bit integer, in milliseconds) and tick spacing
     * for a path-based hit object, and determines whether a foreign slider is short enough (under two beats)
     * to be split into discrete {@link Hit} notes instead of becoming a {@link DrumRoll}.
     * Native osu!taiko beatmaps always keep path-based objects as drum rolls (`shouldConvert = false`).
     *
     * @param hitObject - Source hit object with a slider path.
     * @param beatmap - Working clone of the source beatmap providing timing, difficulty, and format version.
     */
    private shouldConvertSliderToHits(
        hitObject: HitObject & HasPath, beatmap: Beatmap
    ): { shouldConvert: boolean, taikoDuration: number, tickSpacing: number } {

        const spans = isHasRepeats(hitObject) ? spanCount(hitObject) : 1;

        let distance = hitObject.path.expectedDistance ?? 0;
        distance *= TaikoBeatmapConverter.velocity_multiplier;
        distance *= spans;

        const timingPoint = beatmap.controlPoints.timingPointAt(hitObject.startTime);

        let beatLength = timingPoint.beatLength;
        if (isHasSliderVelocity(hitObject))
            beatLength = RulesetExtensions.getPrecisionAdjustedBeatLength(hitObject, timingPoint, "taiko");

        const difficulty = beatmap.difficulty;
        const sliderScoringPointDistance = this.osu_base_scoring_distance *
            (difficulty.sliderMultiplier * TaikoBeatmapConverter.velocity_multiplier) / difficulty.sliderTickRate;

        const taikoVelocity = sliderScoringPointDistance * difficulty.sliderTickRate;
        const taikoDuration = toInt(distance / taikoVelocity * beatLength);

        if (this.isForCurrentRuleset) {
            return {shouldConvert: false, taikoDuration, tickSpacing: 0};
        }

        const osuVelocity = taikoVelocity * (1000 / beatLength);

        if (beatmap.version >= 8)
            beatLength = timingPoint.beatLength;

        const tickSpacing = Math.min(beatLength / difficulty.sliderTickRate, taikoDuration / spans);
        const shouldConvert = tickSpacing > 0 && distance / osuVelocity * 1000 < 2 * beatLength;

        return {
            shouldConvert,
            taikoDuration,
            tickSpacing
        };
    }
}