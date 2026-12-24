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

import type {Judgement} from "../../Ruleset/Judgements";
import {CatchJudgement} from "../Judgements";
import {CatchHitObject} from "./CatchHitObject";

/** Base class for catchable osu!catch objects (fruits, droplets, and bananas) that can trigger or act as targets for hyperdashes. */
export abstract class PalpableCatchHitObject extends CatchHitObject {
    private _hyperDash: boolean = false;
    private _hyperDashTarget?: CatchHitObject;

    /** Remaining horizontal distance margin before this object would trigger a hyperdash to the next object, in osu!pixels (`0` when {@link hyperDash} is `true` or no following object exists). */
    public distanceToHyperDash: number = 0;

    /** Whether catching this object grants a hyperdash toward {@link hyperDashTarget}. */
    public get hyperDash(): boolean {
        return this._hyperDash;
    }

    /**
     * Next object reached via hyperdash after catching this object, or `undefined` if no hyperdash is triggered.
     * Assigning a value also updates {@link hyperDash} to reflect whether the target is defined.
     */
    public get hyperDashTarget(): CatchHitObject | undefined {
        return this._hyperDashTarget;
    }

    public set hyperDashTarget(value: CatchHitObject | undefined) {
        this._hyperDashTarget = value;
        this._hyperDash = value !== undefined;
    }
}

/** Standard catchable fruit representing a single hit circle or a {@link JuiceStream}'s head, repeat, or tail node. */
export class Fruit extends PalpableCatchHitObject {
    /** Creates a {@link CatchJudgement} awarding {@link HitResult.Great}. */
    public override createJudgement(): Judgement {
        return new CatchJudgement();
    }
}