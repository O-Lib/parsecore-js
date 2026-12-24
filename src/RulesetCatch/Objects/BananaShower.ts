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
import {BananaHitSampleInfo} from "../../Parse/Audio";
import {IgnoreJudgement, type Judgement} from "../../Ruleset/Judgements";
import {toF32, toInt} from "../../Utils/ConvertNumber";
import {BananaJudgement} from "../Judgements";
import {CatchHitObject} from "./CatchHitObject";
import {PalpableCatchHitObject} from "./PalpableCatchHitObject";

/** Spinner equivalent in osu!catch that spawns a timed shower of bonus {@link Banana} objects across its duration. */
export class BananaShower extends CatchHitObject implements HasDuration {
    /** Total duration of the banana shower, in milliseconds. */
    public duration: number = 0;

    /**
     * End timestamp of the banana shower (`startTime + duration`), in milliseconds.
     * Assigning a new value updates {@link duration} accordingly.
     */
    public get endTime(): number {
        return this.startTime + this.duration;
    }

    public set endTime(value: number) {
        this.duration = value - this.startTime;
    }

    /** Always `true`, since banana showers terminate the preceding combo group; assignments are ignored. */
    public override get lastInCombo(): boolean {
        return true
    }

    public override set lastInCombo(_value: boolean) {
    }

    public override get isBananaShower(): boolean {
        return true;
    }

    /** Creates an {@link IgnoreJudgement}, as only the nested {@link Banana} objects are judged. */
    public override createJudgement(): Judgement {
        return new IgnoreJudgement();
    }

    /**
     * Generates nested {@link Banana} objects spaced evenly across this shower's duration.
     * Halves the `float32` span repeatedly until spacing is at most `100` ms and steps from
     * truncated integer `startTime` to `endTime` using `float32` accumulation.
     */
    protected override createNestedHitObjects() {
        super.createNestedHitObjects();

        const startTime = toInt(this.startTime);
        const endTime = toInt(this.endTime);

        let spacing = toF32(this.endTime - this.startTime);
        while (spacing > 100) {
            spacing /= 2;
        }

        if (spacing <= 0)
            return;

        let count = 0;
        for (let time = toF32(startTime); time <= endTime; time = toF32(time + spacing)) {
            const banana = new Banana();
            banana.startTime = time;
            banana.bananaIndex = count;
            banana.samples = [new BananaHitSampleInfo(this.createHitSampleInfo())];

            this.addNested(banana);
            count++;
        }
    }
}

/** Bonus banana spawned by a {@link BananaShower}, awarding bonus score ({@link HitResult.LargeBonus}) without affecting combo or accuracy. */
export class Banana extends PalpableCatchHitObject {
    private static readonly default_banana_samples = [new BananaHitSampleInfo()];

    /** Zero-based sequential index of this banana within its parent {@link BananaShower}. */
    public bananaIndex: number = 0;

    /** Initializes a banana with default {@link BananaHitSampleInfo} hit samples. */
    constructor() {
        super();
        this.samples = Banana.default_banana_samples;
    }

    /** Creates a {@link BananaJudgement} awarding {@link HitResult.LargeBonus}. */
    public override createJudgement(): Judgement {
        return new BananaJudgement();
    }
}