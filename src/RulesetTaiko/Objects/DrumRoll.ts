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

import type {HasPath} from "../../Interfaces/HitObjects/HasPath";
import type {BeatmapDifficulty} from "../../Parse/Sections/BeatmapDifficulty";
import type {ControlPointInfo} from "../../Parse/Sections/ControlPointInfo";
import {IgnoreJudgement, type Judgement} from "../../Ruleset/Judgements";
import {PathType} from "../../Ruleset/Objects/Slider/PathType";
import {SliderPath} from "../../Ruleset/Objects/Slider/SliderPath";
import {HitWindows} from "../../Ruleset/Score/HitWindows";
import {Vector2} from "../../Utils/Vector2";
import {TaikoBeatmapConverter} from "../Beatmaps";
import {DrumRollTickJudgement} from "../Judgements";
import type {TaikoHitObject} from "./TaikoHitObject";
import {StrongNestedHitObject, TaikoStrongableHitObject} from "./TaikoStrongableHitObject";

/** Sustained osu!taiko drum roll hit object that spawns evenly spaced {@link DrumRollTick} children over its duration. */
export class DrumRoll extends TaikoStrongableHitObject implements HasPath {
    private readonly base_distance = 100;
    private tickSpacing = 100;

    /** Duration of the drum roll, in milliseconds. */
    public duration = 0;
    /** Scroll speed of the drum roll in osu!pixels per millisecond, computed during {@link applyDefaultsToSelf}. */
    public velocity = 0;
    /** Number of drum roll ticks per beat (`3` when beatmap `sliderTickRate` is `3`, otherwise `4`). */
    public tickRate = 1;

    /** Total travel distance of the drum roll in osu!pixels (`duration * velocity`). */
    public get distance(): number {
        return this.duration * this.velocity;
    }

    /** Linear {@link SliderPath} synthesized from {@link distance} divided by {@link TaikoBeatmapConverter.velocity_multiplier}. */
    public get path(): SliderPath {
        return new SliderPath(
            [Vector2.zero, new Vector2(1)],
            PathType.linear,
            this.distance / TaikoBeatmapConverter.velocity_multiplier
        );
    }

    /**
     * End timestamp of the drum roll (`startTime + duration`), in milliseconds.
     * Assigning a new value updates {@link duration} relative to {@link startTime}.
     */
    public get endTime(): number {
        return this.startTime + this.duration;
    }

    public set endTime(value: number) {
        this.duration = value - this.startTime;
    }

    /** Returns an {@link IgnoreJudgement}, as scoring is handled by nested {@link DrumRollTick} objects. */
    public override createJudgement(): Judgement {
        return new IgnoreJudgement();
    }

    /**
     * Computes {@link velocity}, {@link tickRate}, and internal tick spacing from the active timing point,
     * scroll-speed effect point, and beatmap slider difficulty settings.
     *
     * @param controlPointInfo - Beatmap timing and effect control points.
     * @param difficulty - Beatmap difficulty settings.
     */
    protected override applyDefaultsToSelf(controlPointInfo: ControlPointInfo, difficulty: BeatmapDifficulty) {
        super.applyDefaultsToSelf(controlPointInfo, difficulty);

        const timingPoint = controlPointInfo.timingPointAt(this.startTime);
        const effectPoint = controlPointInfo.effectPointAt(this.startTime);
        const scoringDistance = this.base_distance *
            (difficulty.sliderMultiplier * TaikoBeatmapConverter.velocity_multiplier) *
            effectPoint.scrollSpeed;

        this.velocity = scoringDistance / timingPoint.beatLength;
        this.tickRate = difficulty.sliderTickRate === 3 ? 3 : 4;
        this.tickSpacing = timingPoint.beatLength / this.tickRate;
    }

    /** Generates {@link DrumRollTick} objects spaced by the beat-derived tick spacing from {@link startTime} through {@link endTime} (plus half a tick), then invokes base strong-hit generation. */
    protected override createNestedHitObjects() {
        if (this.tickSpacing !== 0) {
            let first = true;

            for (let t = this.startTime; t < this.endTime + this.tickSpacing / 2; t += this.tickSpacing) {
                const drumRollTick = new DrumRollTick(this);
                drumRollTick.firstTick = first;
                drumRollTick.tickSpacing = this.tickSpacing;
                drumRollTick.startTime = t;
                drumRollTick.isStrong = this.isStrong;
                drumRollTick.samples = this.samples;

                this.addNested(drumRollTick);
                first = false;
            }
        }

        super.createNestedHitObjects();
    }

    /** Returns empty hit windows, since the drum roll body itself is not directly judged. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }

    /** Creates a {@link DrumRollStrongNestedHit} at `startTime` inheriting this drum roll's samples. */
    protected override createStrongNestedHit(startTime: number): StrongNestedHitObject {
        const strongNestedHit = new DrumRollStrongNestedHit(this);
        strongNestedHit.startTime = startTime;
        strongNestedHit.samples = this.samples;

        return strongNestedHit;
    }
}

/** Non-scoring nested strong hit attached to a {@link DrumRoll}; individual ticks handle strong bonus scoring. */
export class DrumRollStrongNestedHit extends StrongNestedHitObject {
    /**
     * Creates a strong nested hit for a {@link DrumRoll}.
     *
     * @param parent - Parent drum roll object.
     */
    constructor(parent: TaikoHitObject) {
        super(parent);
    }

    /** Returns an {@link IgnoreJudgement}, since strong drum roll bonus scoring is awarded per tick. */
    public override createJudgement(): Judgement {
        return new IgnoreJudgement();
    }
}

/** Individual hittable tick nested inside a {@link DrumRoll}. */
export class DrumRollTick extends TaikoStrongableHitObject {
    /** Parent {@link DrumRoll} that generated this tick. */
    public readonly parent: DrumRoll;
    /** Whether this is the first tick of its parent {@link DrumRoll}. */
    public firstTick: boolean = false;
    /** Time interval between adjacent ticks in the parent drum roll, in milliseconds. */
    public tickSpacing: number = 0;

    /**
     * Creates a drum roll tick belonging to the given {@link DrumRoll}.
     *
     * @param parent - Owning drum roll.
     */
    constructor(
        parent: DrumRoll
    ) {
        super();
        this.parent = parent;
    }

    /** Half-window around this tick's start time during which hits register (`tickSpacing / 2`), in milliseconds. */
    public get hitWindow(): number {
        return this.tickSpacing / 2;
    }

    /** Creates a {@link DrumRollTickJudgement} awarding small bonus score. */
    public override createJudgement(): Judgement {
        return new DrumRollTickJudgement();
    }

    /** Returns empty hit windows, as tick timing uses {@link hitWindow} directly. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }

    /** Creates a {@link DrumRollTickStrongNestedHit} at `startTime` inheriting this tick's samples. */
    protected override createStrongNestedHit(startTime: number): StrongNestedHitObject {
        const strongNestedHit = new DrumRollTickStrongNestedHit(this);
        strongNestedHit.startTime = startTime;
        strongNestedHit.samples = this.samples;

        return strongNestedHit;
    }
}

/** Nested bonus hit generated when a {@link DrumRollTick} is strong. */
export class DrumRollTickStrongNestedHit extends StrongNestedHitObject {
    /**
     * Creates a strong nested hit for a {@link DrumRollTick}.
     *
     * @param parent - Parent drum roll tick.
     */
    constructor(parent: TaikoHitObject) {
        super(parent);
    }
}