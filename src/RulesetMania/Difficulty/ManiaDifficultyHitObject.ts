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

import {DifficultyHitObject} from "../../Ruleset/Difficulty/DifficultyHitObject";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import type {ManiaHitObject} from "../Objects/ManiaHitObject";

/** Clock-rate-adjusted wrapper around a {@link ManiaHitObject} tracking its column, per-column delta time, and the most recent object in every column. */
export class ManiaDifficultyHitObject extends DifficultyHitObject {
    private readonly columnIndex: number;

    /** Underlying osu!mania hit object represented by this wrapper. */
    public declare baseObject: ManiaHitObject;
    /** Zero-based key column index containing this object. */
    public readonly column: number;
    /** Clock-rate-adjusted time elapsed since the preceding object in the same {@link column} (or {@link startTime} if none), in milliseconds. */
    public readonly columnStrainTime: number;
    /** Snapshot of the latest preceding {@link ManiaDifficultyHitObject} in each column (indexed by column, `undefined` where no prior object exists). */
    public readonly previousHitObjects: (ManiaDifficultyHitObject | undefined)[];

    /**
     * Wraps an osu!mania hit object and links it to prior objects across all columns.
     *
     * @param hitObject - Current hit object to wrap.
     * @param lastObject - Immediately preceding hit object in the global sorted sequence.
     * @param clockRate - Playback speed multiplier applied to timestamps and deltas.
     * @param objects - Global list of previously constructed difficulty hit objects.
     * @param index - Zero-based position of this object in `objects`.
     * @param perColumnObjects - Per-column lists of previously constructed difficulty hit objects.
     */
    constructor(
        hitObject: HitObject, lastObject: HitObject, clockRate: number, objects: DifficultyHitObject[], index: number,
        private readonly perColumnObjects: DifficultyHitObject[][]
    ) {
        super(hitObject, lastObject, clockRate, objects, index);

        const totalColumns = perColumnObjects.length;

        this.column = this.baseObject.column;
        this.columnIndex = perColumnObjects[this.column].length;
        this.previousHitObjects = new Array<ManiaDifficultyHitObject | undefined>(totalColumns).fill(undefined);

        const previousColumn = this.previousInColumn(0)
        this.columnStrainTime = previousColumn !== undefined
            ? this.startTime - previousColumn.startTime
            : this.startTime

        if (index > 0) {
            const previousNote = objects[index - 1] as ManiaDifficultyHitObject;

            for (let i = 0; i < previousNote.previousHitObjects.length; i++)
                this.previousHitObjects[i] = previousNote.previousHitObjects[i];

            this.previousHitObjects[previousNote.column] = previousNote;
        }
    }

    /**
     * Returns an earlier difficulty hit object in the same {@link column}, or `undefined` if out of bounds.
     *
     * @param backwardsIndex - Number of same-column objects to skip (`0` returns the immediate predecessor in this column).
     */
    public previousInColumn(backwardsIndex: number): ManiaDifficultyHitObject | undefined {
        const index = this.columnIndex - (backwardsIndex + 1);
        return index >= 0 && index < this.perColumnObjects[this.column].length
            ? this.perColumnObjects[this.column][index] as ManiaDifficultyHitObject
            : undefined;
    }

    /**
     * Returns a later difficulty hit object in the same {@link column}, or `undefined` if out of bounds.
     *
     * @param forwardsIndex - Number of same-column objects to skip (`0` returns the immediate successor in this column).
     */
    public nextInColumn(forwardsIndex: number): ManiaDifficultyHitObject | undefined {
        const index = this.columnIndex + (forwardsIndex + 1);
        return index >= 0 && index < this.perColumnObjects[this.column].length
            ? this.perColumnObjects[this.column][index] as ManiaDifficultyHitObject
            : undefined;
    }
}