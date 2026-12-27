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

import type {Direction} from "../../../Enums/Direction.ts";
import {toF32} from "../../../Utils/ConvertNumber.ts";
import type {CatchDifficultyHitObject} from "./CatchDifficultyHitObject.ts";

export class Flow {
    public readonly movementDirection: Direction;
    public distanceMoved: number = 0;
    public strainTime: number = 0;

    constructor(
        private readonly hitObjects: CatchDifficultyHitObject[],
        private readonly flows: Flow[],
        public readonly index: number
    ) {
        this.movementDirection = hitObjects[0].movementDirection;
        this.updateProperties();
    }

    public add(hitObject: CatchDifficultyHitObject): void {
        this.hitObjects.push(hitObject);
        this.updateProperties();
    }

    public isFirst(hitObject: CatchDifficultyHitObject): boolean {
        return hitObject.index === this.hitObjects[0].index;
    }

    public previous(backwardsIndex: number): Flow | undefined {
        const index = this.index - (backwardsIndex + 1);
        return index >= 0 && index < this.flows.length ? this.flows[index] : undefined;
    }

    public next(forwardsIndex: number): Flow | undefined {
        const index = this.index + (forwardsIndex + 1);
        return index >= 0 && index < this.flows.length ? this.flows[index] : undefined;
    }

    private updateProperties(): void {
        this.distanceMoved = this.hitObjects.reduce(
            (acc, h) => toF32(acc + h.distanceMoved), 0
        );
        this.strainTime = Math.max(
            this.hitObjects.reduce((acc, h) => acc + h.deltaTime, 0),
            40
        );
    }
}