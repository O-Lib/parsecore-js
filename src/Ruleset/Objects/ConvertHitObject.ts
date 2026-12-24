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

import {LegacyHitObjectType} from "../../Enums/LegacyHitObjectType";
import type {HasCombo} from "../../Interfaces/HitObjects/HasCombo";
import type {HasDuration} from "../../Interfaces/HitObjects/HasDuration";
import type {HasGenerateTicks} from "../../Interfaces/HitObjects/HasGenerateTicks";
import type {HasLegacyHitObjectType} from "../../Interfaces/HitObjects/HasLegacyHitObjectType";
import type {HasPathWithRepeats} from "../../Interfaces/HitObjects/HasPathWithRepeats";
import type {HasPosition} from "../../Interfaces/HitObjects/HasPosition";
import {spanCount} from "../../Interfaces/HitObjects/HasRepeats";
import type {HasSliderVelocity} from "../../Interfaces/HitObjects/HasSliderVelocity";
import type {HitSampleInfo} from "../../Parse/Audio";
import type {BeatmapDifficulty} from "../../Parse/Sections/BeatmapDifficulty";
import type {ControlPointInfo} from "../../Parse/Sections/ControlPointInfo";
import {Vector2} from "../../Utils/Vector2";
import {IgnoreJudgement, type Judgement} from "../Judgements";
import {HitWindows} from "../Score/HitWindows";
import {HitObject} from "./HitObject";
import type {SliderPath} from "./Slider/SliderPath";

/** Intermediate hit object produced during `.osu` decoding before a {@link BeatmapConverter} turns it into ruleset-specific objects. */
export class ConvertHitObject extends HitObject implements HasCombo, HasPosition, HasLegacyHitObjectType {
    /** Whether this object begins a new combo color. */
    public newCombo: boolean = false;
    /** Number of combo colors to skip when {@link newCombo} is enabled. */
    public comboOffset: number = 0;
    /** Playfield coordinates of this object, in osu!pixels. */
    public position: Vector2 = Vector2.zero;
    /** Legacy `.osu` hit object type bitmask flags parsed for this object. */
    public legacyType: LegacyHitObjectType = LegacyHitObjectType.Circle;

    /**
     * Horizontal playfield coordinate in osu!pixels.
     * Assigning updates {@link position} with a new {@link Vector2}.
     */
    public get x(): number {
        return this.position.x;
    }

    public set x(value: number) {
        this.position = new Vector2(value, this.position.y);
    }

    /**
     * Vertical playfield coordinate in osu!pixels.
     * Assigning updates {@link position} with a new {@link Vector2}.
     */
    public get y(): number {
        return this.position.y;
    }

    public set y(value: number) {
        this.position = new Vector2(this.position.x, value);
    }

    /** Returns an {@link IgnoreJudgement} because raw convert objects are not directly playable. */
    public createJudgement(): Judgement {
        return new IgnoreJudgement();
    }

    /** Returns {@link HitWindows.empty} because raw convert objects carry no playable timing windows. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }
}

/** Decoded hit circle awaiting conversion to a target ruleset. */
export class ConvertCircle extends ConvertHitObject {
}

/** Decoded slider carrying curve geometry, repeat count, and slider velocity settings awaiting conversion to a target ruleset. */
export class ConvertSlider extends ConvertHitObject implements HasPathWithRepeats, HasSliderVelocity, HasGenerateTicks {
    private readonly base_scoring_distance = 100;

    /** Curve geometry describing the slider body in coordinates relative to {@link position}. */
    public path!: SliderPath;
    /** Hit sample lists for each slider node (head, repeats, and tail). */
    public nodeSamples!: HitSampleInfo[][];
    /** Number of times the slider reverses after its initial span (`0` means a single forward pass). */
    public repeatCount: number = 0;
    /** Slider travel speed in osu!pixels per millisecond, computed during {@link applyDefaultsToSelf}. */
    public velocity: number = 1;
    /** Local slider velocity multiplier from the active difficulty control point or per-object override. */
    public sliderVelocityMultiplier: number = 1;
    /** Whether slider ticks should be generated along the slider path. */
    public generateTicks: boolean = true;

    /** Creates a convert slider with {@link legacyType} set to {@link LegacyHitObjectType.Slider}. */
    constructor() {
        super();
        this.legacyType = LegacyHitObjectType.Slider;
    }

    /** Length of a single span along {@link path}, in osu!pixels. */
    public get distance(): number {
        return this.path.distance;
    }

    /** Total active duration across all spans (`spanCount * distance / velocity`), in milliseconds. */
    public get duration(): number {
        return spanCount(this) * this.distance / this.velocity;
    }

    /** End timestamp (`startTime + duration`), in milliseconds. */
    public get endTime(): number {
        return this.startTime + this.duration;
    }

    /**
     * Applies base defaults and computes slider {@link velocity} from the active timing point's beat length,
     * `difficulty.sliderMultiplier`, and {@link sliderVelocityMultiplier}.
     *
     * @param controlPointInfo - Beatmap timing and effect control points.
     * @param difficulty - Beatmap difficulty settings.
     */
    protected override applyDefaultsToSelf(controlPointInfo: ControlPointInfo, difficulty: BeatmapDifficulty) {
        super.applyDefaultsToSelf(controlPointInfo, difficulty);

        const timingPoint = controlPointInfo.timingPointAt(this.startTime);
        const scoringDistance = this.base_scoring_distance *
            difficulty.sliderMultiplier * this.sliderVelocityMultiplier;

        this.velocity = scoringDistance / timingPoint.beatLength;
    }
}

/** Decoded spinner with a duration awaiting conversion to a target ruleset. */
export class ConvertSpinner extends ConvertHitObject implements HasDuration {
    /** Active duration of the spinner, in milliseconds. */
    public duration: number = 0;

    /** Creates a convert spinner with {@link legacyType} set to {@link LegacyHitObjectType.Spinner}. */
    constructor() {
        super();
        this.legacyType = LegacyHitObjectType.Spinner;
    }

    /** End timestamp (`startTime + duration`), in milliseconds. */
    public get endTime(): number {
        return this.startTime + this.duration;
    }
}

/** Decoded mania hold note awaiting conversion to a target ruleset. */
export class ConvertHold extends ConvertHitObject implements HasDuration {
    /** Hold duration from head to tail, in milliseconds. */
    public duration: number = 0;

    /** Creates a convert hold note with {@link legacyType} set to {@link LegacyHitObjectType.Hold}. */
    constructor() {
        super();
        this.legacyType = LegacyHitObjectType.Hold;
    }

    /** End timestamp (`startTime + duration`), in milliseconds. */
    public get endTime(): number {
        return this.startTime + this.duration;
    }
}