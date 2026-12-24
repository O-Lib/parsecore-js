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

import {SliderEventType} from "../../Enums/SliderEventType";
import {curvePositionAt, type HasPathWithRepeats} from "../../Interfaces/HitObjects/HasPathWithRepeats";
import {getNodeSamples, populateNodeSamples, spanCount} from "../../Interfaces/HitObjects/HasRepeats";
import type {HasSliderVelocity} from "../../Interfaces/HitObjects/HasSliderVelocity";
import type {HitSampleInfo} from "../../Parse/Audio";
import type {BeatmapDifficulty} from "../../Parse/Sections/BeatmapDifficulty";
import type {ControlPointInfo} from "../../Parse/Sections/ControlPointInfo";
import {IgnoreJudgement, type Judgement} from "../../Ruleset/Judgements";
import {PathControlPoint} from "../../Ruleset/Objects/Slider/PathControlPoint";
import {generateSliderEvent, type SliderEvent} from "../../Ruleset/Objects/Slider/SliderEventGenerator";
import {SliderPath} from "../../Ruleset/Objects/Slider/SliderPath";
import {toF32, toInt} from "../../Utils/ConvertNumber";
import {clamp} from "../../Utils/MathUtils";
import {RulesetExtensions} from "../../Utils/RulesetExtensions";
import {CatchHitObject} from "./CatchHitObject";
import {Droplet, TinyDroplet} from "./Droplet";
import {Fruit} from "./PalpableCatchHitObject";

/** Slider equivalent in osu!catch that follows a {@link SliderPath} and generates nested {@link Fruit} nodes, {@link Droplet} ticks, and {@link TinyDroplet} sub-ticks. */
export class JuiceStream extends CatchHitObject implements HasPathWithRepeats, HasSliderVelocity {
    private readonly base_scoring_distance = 100;
    private _sliderVelocityMultiplier: number = 1;
    private _path: SliderPath = new SliderPath();

    /** Number of reverse repeats along the path (`0` for a single forward pass). */
    public repeatCount: number = 0;
    /** Multiplier applied to {@link tickDistance}, used to compensate for legacy (`< v8`) beatmap slider velocity scaling. */
    public tickDistanceMultiplier: number = 1;
    /** Path traversal speed computed during {@link applyDefaultsToSelf}, in osu!pixels per millisecond. */
    public velocity: number = 0;
    /** Path distance between consecutive {@link Droplet} ticks computed during {@link applyDefaultsToSelf}, in osu!pixels. */
    public tickDistance: number = 0;
    /** Hit sample lists for each slider node (head, repeats, and tail). */
    public nodeSamples: HitSampleInfo[][] = [];

    /**
     * Per-object slider velocity multiplier from beatmap difficulty control points.
     * Assigned values are clamped to `[0.1, 10]`.
     */
    public get sliderVelocityMultiplier(): number {
        return this._sliderVelocityMultiplier;
    }

    public set sliderVelocityMultiplier(value: number) {
        this._sliderVelocityMultiplier = clamp(value, 0.1, 10);
    }

    /**
     * Curve path defining horizontal positions over the stream's duration.
     * Assigning clones the incoming control points and `expectedDistance` into the internal {@link SliderPath} and invalidates its cached curve.
     */
    public get path(): SliderPath {
        return this._path;
    }

    public set path(value: SliderPath) {
        this._path.controlPoints.length = 0;
        this._path.controlPoints.push(
            ...value.controlPoints.map(c => new PathControlPoint(c.position, c.type))
        );
        this._path.expectedDistance = value.expectedDistance;
        this._path.invalidate();
    }

    /** Total length of {@link path}, in osu!pixels. */
    public get distance(): number {
        return this.path.distance;
    }

    /** Duration of a single pass along {@link path} (`duration / spanCount`), in milliseconds. */
    public get spanDuration(): number {
        return this.duration / spanCount(this);
    }

    /** Final horizontal coordinate at the end of all spans (`effectiveX + curvePositionAt(this, 1).x`), narrowed to `float32` in osu!pixels. */
    public get endX(): number {
        return toF32(this.effectiveX + curvePositionAt(this, 1).x);
    }

    /** Total duration across all spans of the juice stream, in milliseconds. */
    public get duration(): number {
        return spanCount(this) * this.path.distance / this.velocity;
    }

    /** End timestamp of the juice stream (`startTime + duration`), in milliseconds. */
    public get endTime(): number {
        return this.startTime + this.duration;
    }

    /** Creates an {@link IgnoreJudgement}, as only the nested fruits and droplets are judged. */
    public override createJudgement(): Judgement {
        return new IgnoreJudgement();
    }

    /**
     * Applies base defaults and computes {@link velocity} and {@link tickDistance} from the active
     * timing point and beatmap difficulty, using osu!catch's precision-adjusted beat length (`"fruits"`).
     */
    protected override applyDefaultsToSelf(controlPointInfo: ControlPointInfo, difficulty: BeatmapDifficulty) {
        super.applyDefaultsToSelf(controlPointInfo, difficulty);

        const timingPoint = controlPointInfo.timingPointAt(this.startTime);
        this.velocity = this.base_scoring_distance * difficulty.sliderMultiplier /
            RulesetExtensions.getPrecisionAdjustedBeatLength(
                this, timingPoint, "fruits"
            );

        const scoringDistance = this.velocity * timingPoint.beatLength;
        this.tickDistance = scoringDistance / difficulty.sliderTickRate * this.tickDistanceMultiplier;
    }

    /**
     * Populates nested {@link Fruit} nodes (head, repeats, tail), {@link Droplet} ticks, and
     * {@link TinyDroplet} sub-ticks from generated slider events. Whenever the truncated integer gap
     * between consecutive events exceeds `80` ms, tiny droplets are evenly interpolated at halved
     * intervals of at most `100` ms.
     */
    protected override createNestedHitObjects() {
        super.createNestedHitObjects();
        populateNodeSamples(this);

        const dropletSamples = this.samples.map(s => s.createWith("slidertick"));
        const sliderEvent = generateSliderEvent(
            this.startTime,
            this.spanDuration,
            this.velocity,
            this.tickDistance,
            this.path.distance,
            spanCount(this)
        );

        let nodeIndex = 0;
        let lastEvent: SliderEvent | undefined;


        for (const event of sliderEvent) {
            if (lastEvent !== undefined) {
                const sinceLastTick = toInt(event.time) - toInt(lastEvent.time);

                if (sinceLastTick > 80) {
                    let timeBetweenTiny = sinceLastTick;
                    while (timeBetweenTiny > 100) {
                        timeBetweenTiny /= 2;
                    }

                    for (let t = timeBetweenTiny; t < sinceLastTick; t += timeBetweenTiny) {
                        const tinyDroplet = new TinyDroplet();
                        tinyDroplet.startTime = t + lastEvent.time;
                        tinyDroplet.x = this.effectiveX + this.path.positionAt(
                            lastEvent.pathProgress + t / sinceLastTick * (event.pathProgress - lastEvent.pathProgress)
                        ).x;

                        this.addNested(tinyDroplet);
                    }
                }
            }

            lastEvent = event;

            switch (event.type) {
                case SliderEventType.Tick: {
                    const droplet = new Droplet();
                    droplet.samples = dropletSamples;
                    droplet.startTime = event.time;
                    droplet.x = this.effectiveX + this.path.positionAt(event.pathProgress).x;

                    this.addNested(droplet);
                    break;
                }

                case SliderEventType.Head:
                case SliderEventType.Repeat:
                case SliderEventType.Tail: {
                    const fruit = new Fruit();
                    fruit.startTime = event.time;
                    fruit.samples = getNodeSamples(this, nodeIndex++);
                    fruit.x = this.effectiveX + this.path.positionAt(event.pathProgress).x;

                    this.addNested(fruit);
                    break;
                }
            }
        }
    }
}