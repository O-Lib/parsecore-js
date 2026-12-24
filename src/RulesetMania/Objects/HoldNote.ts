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

import type {HasDuration} from "../../Interfaces/HitObjects/HasDuration";
import type {HitSampleInfo} from "../../Parse/Audio";
import {IgnoreJudgement, type Judgement} from "../../Ruleset/Judgements";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import {HitWindows} from "../../Ruleset/Score/HitWindows";
import {HoldNoteBodyJudgement} from "../Judgements";
import {ManiaHitObject} from "./ManiaHitObject";
import {HeadNote, TailNote} from "./Note";

/** Sustained osu!mania hold note (long note) composed of nested {@link HeadNote}, {@link TailNote}, and {@link HoldNoteBody} child objects. */
export class HoldNote extends ManiaHitObject implements HasDuration {
    private _duration: number = 0;

    /** Hit samples assigned to the hold note's endpoints (head at index `0`, tail at the final index). */
    public nodeSamples?: HitSampleInfo[][];
    /** Nested head note judged when the hold begins, populated during {@link createNestedHitObjects}. */
    public head?: HeadNote;
    /** Nested tail note judged when the hold ends, populated during {@link createNestedHitObjects}. */
    public tail?: TailNote;
    /** Nested hold body tracking continuous hold state between {@link head} and {@link tail}. */
    public body?: HoldNoteBody;
    /** Whether slider-style looping samples should play while this hold note is held (typically `true` for slider converts). */
    public playSlidingSamples: boolean = false;

    /**
     * Start timestamp of this hold note, in milliseconds.
     * Assigning a new value also updates {@link head}'s start time and repositions {@link tail} to {@link endTime}.
     */
    public override get startTime(): number {
        return super.startTime;
    }

    public override set startTime(value: number) {
        super.startTime = value;

        if (this.head !== undefined)
            this.head.startTime = value;

        if (this.tail !== undefined)
            this.tail.startTime = this.endTime;
    }

    /**
     * Zero-based key column index containing this hold note.
     * Assigning a new value propagates the column to {@link head} and {@link tail} when initialized.
     */
    public override get column(): number {
        return super.column;
    }

    public override set column(value: number) {
        super.column = value;

        if (this.head !== undefined)
            this.head.column = value;

        if (this.tail !== undefined)
            this.tail.column = value;
    }

    /**
     * Length of the hold note from start to release, in milliseconds.
     * Assigning a new value repositions {@link tail} to the updated {@link endTime}.
     */
    public get duration(): number {
        return this._duration;
    }

    public set duration(value: number) {
        this._duration = value;

        if (this.tail !== undefined)
            this.tail.startTime = this.endTime;
    }

    /**
     * Release timestamp of this hold note (`startTime + duration`), in milliseconds.
     * Assigning a new value adjusts {@link duration} relative to {@link startTime}.
     */
    public get endTime(): number {
        return this.startTime + this.duration;
    }

    public set endTime(value: number) {
        this.duration = value - this.startTime;
    }

    /**
     * Builds the default two-element {@link nodeSamples} list pairing `hitObject.samples` for the head with an empty array for the tail.
     *
     * @param hitObject - Source hit object supplying head samples.
     */
    public static createDefaultNodeSamples(hitObject: HitObject): HitSampleInfo[][] {
        return [hitObject.samples, []];
    }

    /**
     * Returns the sample list at `nodeIndex` in {@link nodeSamples}, falling back to {@link samples} when absent or out of bounds.
     *
     * @param nodeIndex - Zero-based endpoint index (`0` for head, last index for tail).
     */
    public getNodeSamples(nodeIndex: number): HitSampleInfo[] {
        return this.nodeSamples && nodeIndex >= 0 && nodeIndex < this.nodeSamples.length
            ? this.nodeSamples[nodeIndex]
            : this.samples;
    }

    /** Returns an {@link IgnoreJudgement} because scoring is handled by the nested {@link head}, {@link tail}, and {@link body} objects. */
    public override createJudgement(): Judgement {
        return new IgnoreJudgement();
    }

    /** Initializes {@link nodeSamples} if unset and registers the nested {@link head}, {@link tail}, and {@link body} hit objects. */
    protected override createNestedHitObjects() {
        super.createNestedHitObjects();
        this.nodeSamples ??= HoldNote.createDefaultNodeSamples(this);

        const head = new HeadNote();
        head.startTime = this.startTime;
        head.column = this.column;
        head.samples = this.getNodeSamples(0);

        this.head = head;
        this.addNested(head);

        const tail = new TailNote();
        tail.startTime = this.endTime;
        tail.column = this.column;
        tail.samples = this.getNodeSamples(this.nodeSamples.length - 1);

        this.tail = tail;
        this.addNested(tail);

        const holdBody = new HoldNoteBody();
        holdBody.startTime = this.startTime;
        holdBody.column = this.column;
        holdBody.duration = this.duration;

        this.body = holdBody;
        this.addNested(holdBody);
    }

    /** Returns {@link HitWindows.empty} because timing windows belong to {@link head} and {@link tail} rather than the outer hold container. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }
}

/** Nested body segment of a {@link HoldNote} representing the sustained portion between head and tail. */
export class HoldNoteBody extends ManiaHitObject implements HasDuration {
    /** Duration of the held segment, in milliseconds. */
    public duration: number = 0;

    /** End timestamp of the hold body (`startTime + duration`), in milliseconds. */
    public get endTime(): number {
        return this.startTime + this.duration;
    }

    /** Returns a {@link HoldNoteBodyJudgement} that ignores hits while held and breaks combo on early release. */
    public override createJudgement(): Judgement {
        return new HoldNoteBodyJudgement();
    }

    /** Returns {@link HitWindows.empty} since hold body state is evaluated continuously rather than by timing offset. */
    protected override createHitWindows(): HitWindows {
        return HitWindows.empty();
    }
}