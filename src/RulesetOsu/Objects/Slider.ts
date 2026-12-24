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
import type {HasGenerateTicks} from "../../Interfaces/HitObjects/HasGenerateTicks";
import {curvePositionAt, type HasPathWithRepeats} from "../../Interfaces/HitObjects/HasPathWithRepeats";
import {getNodeSamples, populateNodeSamples, spanCount} from "../../Interfaces/HitObjects/HasRepeats";
import type {HasSliderVelocity} from "../../Interfaces/HitObjects/HasSliderVelocity";
import {HitSampleInfo} from "../../Parse/Audio";
import type {BeatmapDifficulty} from "../../Parse/Sections/BeatmapDifficulty";
import type {ControlPointInfo} from "../../Parse/Sections/ControlPointInfo";
import type {Judgement} from "../../Ruleset/Judgements";
import {PathControlPoint} from "../../Ruleset/Objects/Slider/PathControlPoint";
import {generateSliderEvent} from "../../Ruleset/Objects/Slider/SliderEventGenerator";
import {SliderPath} from "../../Ruleset/Objects/Slider/SliderPath";
import {HitWindows} from "../../Ruleset/Score/HitWindows";
import {toF32} from "../../Utils/ConvertNumber.ts";
import {clamp} from "../../Utils/MathUtils";
import {RulesetExtensions} from "../../Utils/RulesetExtensions";
import type {Vector2} from "../../Utils/Vector2";
import {
    LegacyTailJudgement,
    OsuIgnoreJudgement,
    OsuJudgement,
    SliderEndJudgement,
    SliderTickJudgement,
    TailJudgement
} from "../Judgements";
import {HitCircle, OsuHitObject} from "./OsuHitObject";

/** osu!standard slider object defined by a {@link SliderPath}, repeat count, velocity, and nested head, tick, repeat, and tail objects. */
export class Slider extends OsuHitObject implements HasPathWithRepeats, HasSliderVelocity, HasGenerateTicks {
    private readonly _path: SliderPath = new SliderPath();
    private _repeatCount: number = 0;
    private _isClassicSlider: boolean = false;
    private _sliderVelocityMultiplier: number = 1;
    private _endPosition?: Vector2;

    /** Cursor travel speed along the slider path in osu!pixels per millisecond, computed during {@link applyDefaultsToSelf}. */
    public velocity: number = 0;
    /** Hit sound sample sets assigned to each slider node (head, repeats, and tail). */
    public nodeSamples: HitSampleInfo[][] = [];
    /** Distance between consecutive slider ticks along the path in osu!pixels (`Infinity` when {@link generateTicks} is `false`). */
    public tickDistance: number = 0;
    /** Multiplier applied to {@link tickDistance}, used to preserve legacy spacing on beatmap versions below 8. */
    public tickDistanceMultiplier: number = 1;
    /** Whether intermediate {@link SliderTick} objects are generated along this slider. */
    public generateTicks: boolean = true;
    /** Nested {@link SliderHeadCircle} placed at the slider start, populated during {@link createNestedHitObjects}. */
    public headCircle?: SliderHeadCircle;
    /** Nested {@link SliderTailCircle} placed at the slider end, populated during {@link createNestedHitObjects}. */
    public tailCircle?: SliderTailCircle;
    /** Final nested {@link SliderRepeat} created on this slider, if it has at least one repeat. */
    public lastRepeat?: SliderRepeat;

    /** Initializes a slider with Catmull path optimization enabled. */
    constructor() {
        super();
        this._path.optimiseCatmull = true;
    }

    /**
     * Curve geometry of this slider relative to {@link position}.
     * Assigning a new path copies its control points and expected distance, invalidates the cached curve, and refreshes nested object positions.
     */
    public get path(): SliderPath {
        return this._path;
    }

    public set path(value: SliderPath) {
        this._path.controlPoints.length = 0;
        this._path.controlPoints.push(...value.controlPoints.map(
            c => new PathControlPoint(c.position, c.type)
        ));
        this._path.expectedDistance = value.expectedDistance;
        this._path.invalidate();
        this.updateNestedPositions();
    }

    /**
     * Number of times the slider reverses direction after the initial span (`0` for a single-pass slider).
     * Assigning a new value updates nested object positions.
     */
    public get repeatCount(): number {
        return this._repeatCount;
    }

    public set repeatCount(value: number) {
        this._repeatCount = value;
        this.updateNestedPositions();
    }

    /**
     * Whether classic (legacy) slider judgement rules are active.
     * Assigning a new value propagates the flag to {@link headCircle} and {@link tailCircle}.
     */
    public get isClassicSlider(): boolean {
        return this._isClassicSlider;
    }

    public set isClassicSlider(value: boolean) {
        this._isClassicSlider = value;

        if (this.headCircle)
            this.headCircle.isClassicSlider = value;

        if (this.tailCircle)
            this.tailCircle.isClassicSlider = value;
    }

    /**
     * Per-object slider velocity multiplier from timing/difficulty control points.
     * Assigned values are clamped to `[0.1, 10]`.
     */
    public get sliderVelocityMultiplier(): number {
        return this._sliderVelocityMultiplier;
    }

    public set sliderVelocityMultiplier(value: number) {
        this._sliderVelocityMultiplier = clamp(value, 0.1, 10);
    }

    /**
     * Unstacked starting position of the slider in osu!pixels.
     * Assigning a new position also updates all nested hit object positions.
     */
    public override get position(): Vector2 {
        return super.position;
    }

    public override set position(value: Vector2) {
        super.position = value;
        this.updateNestedPositions();
    }

    /** End timestamp of the slider in milliseconds, derived from total span distance and {@link velocity}. */
    public get endTime(): number {
        return this.startTime + spanCount(this) * this.path.distance / this.velocity;
    }

    /** Total slider duration across all spans, in milliseconds. */
    public get duration(): number {
        return this.endTime - this.startTime;
    }

    /** Length of a single slider span along {@link path}, in osu!pixels. */
    public get distance(): number {
        return this.path.distance;
    }

    /** Duration of a single forward or reverse traversal of the slider, in milliseconds. */
    public get spanDuration(): number {
        return this.duration / spanCount(this);
    }

    /** Cached unstacked end position of the slider in osu!pixels, accounting for odd or even repeat counts. */
    public override get endPosition(): Vector2 {
        if (this._endPosition)
            return this._endPosition;

        this._endPosition ??= this.position.add(curvePositionAt(this, 1));
        return this._endPosition;
    }

    /** Returns an {@link OsuJudgement} under classic slider rules, or an {@link OsuIgnoreJudgement} when modern head/tail judgements apply. */
    public override createJudgement(): Judgement {
        return this.isClassicSlider ? new OsuJudgement() : new OsuIgnoreJudgement();
    }

    /**
     * Computes slider {@link velocity} and {@link tickDistance} from the active timing point and beatmap difficulty
     * using osu!standard precision-adjusted beat length.
     *
     * @param controlPointInfo - Beatmap timing and effect control points.
     * @param difficulty - Beatmap difficulty settings.
     */
    protected override applyDefaultsToSelf(controlPointInfo: ControlPointInfo, difficulty: BeatmapDifficulty) {
        super.applyDefaultsToSelf(controlPointInfo, difficulty);

        const timingPoint = controlPointInfo.timingPointAt(this.startTime);
        this.velocity = Slider.base_scoring_distance * difficulty.sliderMultiplier /
            RulesetExtensions.getPrecisionAdjustedBeatLength(this, timingPoint, "osu");

        const scoringDistance = this.velocity * timingPoint.beatLength;
        this.tickDistance = this.generateTicks
            ? scoringDistance / difficulty.sliderTickRate * this.tickDistanceMultiplier
            : Number.POSITIVE_INFINITY;
    }

    /** Generates and registers nested {@link SliderHeadCircle}, {@link SliderTick}, {@link SliderRepeat}, and {@link SliderTailCircle} objects, then assigns their hit samples. */
    protected override createNestedHitObjects() {
        super.createNestedHitObjects();

        const sliderEvents = generateSliderEvent(
            this.startTime,
            this.spanDuration,
            this.velocity,
            this.tickDistance,
            this.path.distance,
            spanCount(this)
        );

        for (const event of sliderEvents) {
            switch (event.type) {
                case SliderEventType.Tick: {
                    const sliderTick = new SliderTick();
                    sliderTick.spanIndex = event.spanIndex;
                    sliderTick.spanStartTime = event.spanStartTime;
                    sliderTick.startTime = event.time;
                    sliderTick.position = this.position.add(this.path.positionAt(event.pathProgress));
                    sliderTick.pathProgress = event.pathProgress;
                    sliderTick.stackHeight = this.stackHeight;

                    this.addNested(sliderTick);
                    break;
                }

                case SliderEventType.Head: {
                    const headCircle = new SliderHeadCircle();
                    headCircle.startTime = event.time;
                    headCircle.position = this.position;
                    headCircle.stackHeight = this.stackHeight;
                    headCircle.isClassicSlider = this.isClassicSlider;

                    this.headCircle = headCircle;
                    this.addNested(headCircle);
                    break;
                }

                case SliderEventType.Tail: {
                    const tailCircle = new SliderTailCircle(this);
                    tailCircle.repeatIndex = event.spanIndex;
                    tailCircle.startTime = event.time;
                    tailCircle.position = this.endPosition;
                    tailCircle.stackHeight = this.stackHeight;
                    tailCircle.isClassicSlider = this.isClassicSlider;

                    this.tailCircle = tailCircle;
                    this.addNested(tailCircle);
                    break;
                }

                case SliderEventType.Repeat: {
                    const sliderRepeat = new SliderRepeat(this);
                    sliderRepeat.repeatIndex = event.spanIndex;
                    sliderRepeat.startTime = this.startTime + (event.spanIndex + 1) * this.spanDuration;
                    sliderRepeat.position = this.position.add(this.path.positionAt(event.pathProgress));
                    sliderRepeat.stackHeight = this.stackHeight;
                    sliderRepeat.pathProgress = event.pathProgress;

                    this.lastRepeat = sliderRepeat;
                    this.addNested(sliderRepeat);
                    break;
                }
            }
        }

        this.updateNestedSamples();
    }

    /** Returns empty hit windows because timing accuracy is judged on the slider's nested objects rather than the slider container itself. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }

    /** Populates node samples and assigns derived hit sounds to {@link headCircle}, nested ticks, and repeats. */
    protected updateNestedSamples(): void {
        populateNodeSamples(this);

        const tickSample = (this.samples.find(s => s.name === HitSampleInfo.hit_normal)
            ?? this.samples.at(0))?.createWith("slidertick");

        for (const nested of this.nestedHitObjects) {
            if (nested instanceof SliderTick) {
                nested.samples.length = 0;

                if (tickSample !== undefined)
                    nested.samples.push(tickSample);
            } else if (nested instanceof SliderRepeat)
                nested.samples = getNodeSamples(this, nested.repeatIndex + 1);
        }

        if (this.headCircle)
            this.headCircle.samples = getNodeSamples(this, 0);
    }

    /** Invalidates the cached end position and recalculates positions of all nested slider objects from {@link position} and {@link path}. */
    private updateNestedPositions(): void {
        this._endPosition = undefined;

        for (const nested of this.nestedHitObjects) {
            if (nested instanceof SliderHeadCircle)
                nested.position = this.position;

            else if (nested instanceof SliderTailCircle)
                nested.position = this.endPosition;

            else if (nested instanceof SliderRepeat)
                nested.position = this.position.add(this.path.positionAt(nested.pathProgress));

            else if (nested instanceof SliderTick)
                nested.position = this.position.add(this.path.positionAt(nested.pathProgress));
        }
    }
}

/** Nested hit circle at the start of a {@link Slider}. */
export class SliderHeadCircle extends HitCircle {
    /** Whether classic slider rules apply, switching the judgement to {@link SliderTickJudgement}. */
    public isClassicSlider: boolean = false;

    /** Returns {@link SliderTickJudgement} when {@link isClassicSlider} is `true`, otherwise delegates to {@link HitCircle.createJudgement}. */
    public override createJudgement(): Judgement {
        return this.isClassicSlider ? new SliderTickJudgement() : super.createJudgement();
    }
}

/** Intermediate tracking point generated along a {@link Slider} span. */
export class SliderTick extends OsuHitObject {
    /** Zero-based index of the slider span containing this tick. */
    public spanIndex: number = 0;
    /** Start timestamp of the containing slider span, in milliseconds. */
    public spanStartTime: number = 0;
    /** Normalized position along the slider path in `[0, 1]`. */
    public pathProgress: number = 0;

    /** Creates a {@link SliderTickJudgement} for this tick. */
    public override createJudgement(): Judgement {
        return new SliderTickJudgement();
    }

    /**
     * Adjusts {@link timePreempt} relative to {@link spanStartTime}, using `0.66 * timePreempt`
     * (in `float32`) on the first span and a fixed `200` ms offset on repeat spans.
     *
     * @param controlPointInfo - Beatmap timing and effect control points.
     * @param difficulty - Beatmap difficulty settings.
     */
    protected override applyDefaultsToSelf(controlPointInfo: ControlPointInfo, difficulty: BeatmapDifficulty) {
        super.applyDefaultsToSelf(controlPointInfo, difficulty);

        let offset = this.timePreempt * toF32(0.66);

        if (this.spanIndex > 0)
            offset = 200;

        this.timePreempt = (this.startTime - this.spanStartTime) / 2 + offset;
    }

    /** Returns empty hit windows since slider ticks are judged by cursor tracking rather than tap timing. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }
}

/** Base class for nested objects located at the end of a slider span ({@link SliderRepeat} and {@link SliderTailCircle}). */
export abstract class SliderEndCircle extends HitCircle {
    /** Zero-based span index where this end circle occurs. */
    public repeatIndex: number = 0;

    /**
     * Creates a slider end circle attached to a parent slider.
     *
     * @param slider - Parent {@link Slider} that owns this end object.
     */
    protected constructor(
        protected readonly slider: Slider
    ) {
        super();
    }

    /** Duration of a single span on the parent slider, in milliseconds. */
    public get spanDuration(): number {
        return this.slider.spanDuration;
    }

    /** Creates a {@link SliderEndJudgement}. */
    public override createJudgement(): Judgement {
        return new SliderEndJudgement();
    }

    /**
     * Sets {@link timePreempt} and {@link timeFadeIn} based on {@link repeatIndex}:
     * repeat spans use zero fade-in and `2 * spanDuration` preempt, while the initial span adds its offset from the slider start.
     *
     * @param controlPointInfo - Beatmap timing and effect control points.
     * @param difficulty - Beatmap difficulty settings.
     */
    protected override applyDefaultsToSelf(controlPointInfo: ControlPointInfo, difficulty: BeatmapDifficulty) {
        super.applyDefaultsToSelf(controlPointInfo, difficulty);

        if (this.repeatIndex > 0) {
            this.timeFadeIn = 0;
            this.timePreempt = this.spanDuration * 2;
        } else
            this.timePreempt += this.startTime - this.slider.startTime;
    }

    /** Returns empty hit windows since slider repeats and tails are judged by tracking state. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }
}

/** Nested turnaround point between consecutive spans of a repeating {@link Slider}. */
export class SliderRepeat extends SliderEndCircle {
    /** Normalized position along the slider path (`0` or `1`) where the reversal occurs. */
    public pathProgress: number = 0;

    /**
     * Creates a repeat point belonging to `slider`.
     *
     * @param slider - Parent {@link Slider}.
     */
    constructor(slider: Slider) {
        super(slider);
    }
}

/** Nested final tracking point at the end of a {@link Slider}. */
export class SliderTailCircle extends SliderEndCircle {
    /** Whether classic slider rules apply, switching the judgement to {@link LegacyTailJudgement}. */
    public isClassicSlider: boolean = false;

    /**
     * Creates a tail circle belonging to `slider`.
     *
     * @param slider - Parent {@link Slider}.
     */
    constructor(slider: Slider) {
        super(slider);
    }

    /** Returns {@link LegacyTailJudgement} when {@link isClassicSlider} is `true`, or {@link TailJudgement} otherwise. */
    public override createJudgement(): Judgement {
        return this.isClassicSlider ? new LegacyTailJudgement() : new TailJudgement();
    }
}