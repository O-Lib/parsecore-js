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

import {ManiaHitObject} from "../Objects/ManiaHitObject";

/** Container for a group of converted {@link ManiaHitObject} instances and the set of columns they occupy. */
export class Pattern {
    private _hitObjects?: ManiaHitObject[];
    private containedColumns?: Set<number>;

    /** Hit objects belonging to this pattern (returns an empty array when none have been added). */
    public get hitObjects(): ManiaHitObject[] {
        return this._hitObjects ?? [];
    }

    /** Number of distinct columns occupied by at least one object in this pattern. */
    public get columnWithObjects(): number {
        return this.containedColumns?.size ?? 0;
    }

    /**
     * Checks whether any hit object in this pattern occupies `column`.
     *
     * @param column - Zero-based column index to test.
     */
    public columnHasObject(column: number): boolean {
        return this.containedColumns?.has(column) === true;
    }

    /**
     * Appends a single {@link ManiaHitObject} to this pattern and marks its column as occupied.
     *
     * @param hitObject - Mania hit object to add.
     */
    public add(hitObject: ManiaHitObject): void;
    /**
     * Merges all hit objects and occupied columns from another {@link Pattern} into this pattern.
     *
     * @param pattern - Source pattern whose objects are appended.
     */
    public add(pattern: Pattern): void;
    public add(value: ManiaHitObject | Pattern): void {
        this._hitObjects ??= [];
        this.containedColumns ??= new Set<number>();

        if (value instanceof ManiaHitObject) {
            this._hitObjects.push(value);
            this.containedColumns.add(value.column);
            return;
        }

        if (value._hitObjects !== undefined) {
            this._hitObjects.push(...value._hitObjects);

            for (const hitObject of value._hitObjects)
                this.containedColumns.add(hitObject.column);
        }
    }

    /** Removes all hit objects and clears tracked occupied columns from this pattern. */
    public clear(): void {
        if (this._hitObjects !== undefined)
            this._hitObjects.length = 0;

        this.containedColumns?.clear();
    }
}