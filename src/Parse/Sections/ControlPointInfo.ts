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

import {addInPlace, binarySearch, remove} from "../../Utils/Array";
import type {ControlPoint} from './ControlPoints/ControlPoint';
import {ControlPointGroup} from './ControlPoints/ControlPointGroup';
import {DifficultyControlPoint} from "./ControlPoints/DifficultyControlPoint";
import {EffectControlPoint} from './ControlPoints/EffectControlPoint';
import {SampleControlPoint} from "./ControlPoints/SampleControlPoint";
import {TimingControlPoint} from './ControlPoints/TimingControlPoint';

const sortedTime = (a: ControlPoint, b: ControlPoint) => a.time - b.time;

/** Stores and queries a beatmap's control points sorted by timestamp and grouped by shared times. */
export class ControlPointInfo {
    private readonly _timingPoints: TimingControlPoint[] = [];
    private readonly _effectPoints: EffectControlPoint[] = [];
    private readonly _groups: ControlPointGroup[] = [];

    /** All timing control points sorted by ascending timestamp. */
    public get timingPoints(): TimingControlPoint[] {
        return this._timingPoints;
    }

    /** All effect control points sorted by ascending timestamp. */
    public get effectPoints(): EffectControlPoint[] {
        return this._effectPoints;
    }

    /** Timestamp-keyed control point groups sorted by ascending timestamp. */
    public get groups(): ControlPointGroup[] {
        return this._groups;
    }

    /** Flattened list of every control point across all {@link groups}. */
    public get allControlPoints(): ControlPoint[] {
        return this.groups.flatMap(g => g.controlPoints);
    }

    /**
     * Returns the active {@link EffectControlPoint} at `time`, or {@link EffectControlPoint.default} if none precedes it.
     *
     * @param time - Query timestamp in milliseconds.
     */
    public effectPointAt(time: number): EffectControlPoint {
        return this.binarySearchWithFallBack(this._effectPoints, time, EffectControlPoint.default);
    }

    /**
     * Returns the active {@link TimingControlPoint} at `time`, falling back to the first timing point
     * in the beatmap or {@link TimingControlPoint.default} when none exist.
     *
     * @param time - Query timestamp in milliseconds.
     */
    public timingPointAt(time: number): TimingControlPoint {
        const list = this._timingPoints;
        const fallback = list.length > 0
            ? list[0]
            : TimingControlPoint.default;

        return this.binarySearchWithFallBack(list, time, fallback);
    }

    /**
     * Adds a control point at `time` unless it is redundant with the currently active control point of its type.
     * Replaces any existing control point of the same class already in the target timestamp group.
     *
     * @param time - Timestamp in milliseconds.
     * @param controlPoint - Control point to insert.
     * @returns `true` if the control point was added; `false` if skipped as redundant.
     */
    public add(time: number, controlPoint: ControlPoint): boolean {
        if (this.checkAlreadyExisting(time, controlPoint))
            return false;

        const removed = this.groupAt(time, true)?.add(controlPoint);
        if (removed !== undefined)
            this.controlPointRemoved(removed);

        this.controlPointAdded(controlPoint);
        return true;
    }

    /**
     * Looks up the {@link ControlPointGroup} at `time` via binary search.
     *
     * @param time - Target timestamp in milliseconds.
     * @param addPoint - When `true`, creates and inserts a new group if none exists at `time`.
     * @returns The matching or newly inserted group, or `null` when absent and `addPoint` is `false`.
     */
    public groupAt(time: number, addPoint: boolean = false): ControlPointGroup | null {
        const newGroup = new ControlPointGroup(time);
        const i = binarySearch(
            this.groups, newGroup, (a, b) => a.time - b.time
        );

        if (i >= 0)
            return this.groups[i];

        if (addPoint) {
            this.groups.splice(~i, 0, newGroup);
            return newGroup;
        }

        return null;
    }

    /** Creates a deep copy of this collection, preserving its runtime subclass and cloning every control point. */
    public clone(): ControlPointInfo {
        const cloned = new (this.constructor as new () => ControlPointInfo)();

        for (const point of this.allControlPoints)
            cloned.add(point.time, point.clone());

        return cloned;
    }

    /**
     * Finds the latest control point in `list` at or before `time`, returning `fallback` when none exists.
     *
     * @typeParam T - Control point subtype stored in `list`.
     * @param list - Time-sorted array of control points to search.
     * @param time - Query timestamp in milliseconds.
     * @param fallback - Control point returned when `time` precedes the first entry or `list` is empty.
     */
    public binarySearchWithFallBack<T extends ControlPoint>(list: T[], time: number, fallback: T): T {
        return this.binarySearch(list, time) ?? fallback;
    }

    /**
     * Finds the rightmost control point in `list` whose timestamp is less than or equal to `time`,
     * or `undefined` if none precedes or matches `time`.
     *
     * @typeParam T - Control point subtype stored in `list`.
     * @param list - Time-sorted array of control points to search.
     * @param time - Query timestamp in milliseconds.
     * @throws If `list` is nullish.
     */
    public binarySearch<T extends ControlPoint>(list: T[], time: number): T | undefined {
        if (!list)
            throw new Error('The list cannot be null.');

        let index = this.binarySearchIndex(list, time, EqualitySelection.rightmost);

        if (index < 0)
            index = ~index - 1;

        return index >= 0 ? list[index] : undefined;
    }

    /**
     * Checks whether `point` is redundant with the control point already active at `time`.
     *
     * @param time - Target timestamp in milliseconds.
     * @param point - Candidate control point to test.
     */
    protected checkAlreadyExisting(time: number, point: ControlPoint): boolean {
        let controlPoint: ControlPoint | undefined;

        if (point instanceof TimingControlPoint)
            controlPoint = this.binarySearch(this.timingPoints, time);
        else if (point instanceof EffectControlPoint)
            controlPoint = this.effectPointAt(time);

        return point?.isRedundant(controlPoint) === true;
    }

    /**
     * Inserts a newly added control point into its type-specific sorted backing list.
     *
     * @param controlPoint - Control point that was added to a group.
     */
    protected controlPointAdded(controlPoint: ControlPoint): void {
        if (controlPoint instanceof TimingControlPoint)
            addInPlace(this._timingPoints, controlPoint, sortedTime);
        else if (controlPoint instanceof EffectControlPoint)
            addInPlace(this._effectPoints, controlPoint, sortedTime);
        else
            return;
    }

    /**
     * Removes a replaced control point from its type-specific backing list.
     *
     * @param controlPoint - Control point that was removed from a group.
     */
    protected controlPointRemoved(controlPoint: ControlPoint): void {
        if (controlPoint instanceof TimingControlPoint)
            remove(this._timingPoints, controlPoint);
        else if (controlPoint instanceof EffectControlPoint)
            remove(this._effectPoints, controlPoint);
        else
            return;
    }

    /**
     * Binary searches `list` for `time`, resolving duplicate timestamps according to `equalitySelection`.
     * Returns the matched index when found, or the bitwise complement (`~insertionIndex`) of the insertion point when absent.
     *
     * @typeParam T - Control point subtype stored in `list`.
     * @param list - Time-sorted array of control points to search.
     * @param time - Query timestamp in milliseconds.
     * @param equalitySelection - Strategy for picking an index when multiple entries share `time`.
     * @throws If `list` is nullish.
     */
    private binarySearchIndex<T extends ControlPoint>(
        list: T[],
        time: number,
        equalitySelection: EqualitySelection
    ): number {
        if (!list) throw new Error('The list cannot be null.');

        const n = list.length;

        if (n === 0 || time < list[0].time)
            return -1;

        if (time > list.at(-1)!.time)
            return ~n;

        let l = 0;
        let r = n - 1;
        let found = false;

        while (l <= r) {
            const pivot = l + ((r - l) >> 1);

            if (list[pivot].time < time)
                l = pivot + 1;
            else if (list[pivot].time > time)
                r = pivot - 1;
            else {
                found = true;

                switch (equalitySelection) {
                    case EqualitySelection.leftmost:
                        r = pivot - 1;
                        break;

                    case EqualitySelection.rightmost:
                        l = pivot + 1;
                        break;

                    default:
                        return pivot;
                }
            }
        }

        if (!found)
            return ~l;

        switch (equalitySelection) {
            case EqualitySelection.leftmost:
                return l;

            default:
                return l - 1;
        }
    }
}

/**
 * Extension of {@link ControlPointInfo} that also tracks legacy {@link SampleControlPoint}
 * and {@link DifficultyControlPoint} lists decoded from `.osu` files.
 */
export class LegacyControlPointInfo extends ControlPointInfo {
    private readonly _samplePoints: SampleControlPoint[] = [];
    private readonly _difficultyPoints: DifficultyControlPoint[] = [];

    /** All sample control points sorted by ascending timestamp. */
    public get samplePoints(): SampleControlPoint[] {
        return this._samplePoints;
    }

    /** All difficulty control points sorted by ascending timestamp. */
    public get difficultyPoints(): DifficultyControlPoint[] {
        return this._difficultyPoints;
    }

    /**
     * Returns the active {@link SampleControlPoint} at `time`, falling back to the first sample point
     * or {@link SampleControlPoint.default} when none exist.
     *
     * @param time - Query timestamp in milliseconds.
     */
    public samplePointAt(time: number): SampleControlPoint {
        const list = this._samplePoints;
        const fallback = list.length > 0 ? list[0] : SampleControlPoint.default;
        return this.binarySearchWithFallBack(list, time, fallback);
    }

    /**
     * Returns the active {@link DifficultyControlPoint} at `time`, or {@link DifficultyControlPoint.default} if none precedes it.
     *
     * @param time - Query timestamp in milliseconds.
     */
    public difficultyPointAt(time: number): DifficultyControlPoint {
        return this.binarySearchWithFallBack(this._difficultyPoints, time, DifficultyControlPoint.default);
    }

    /** Extends redundancy checks to {@link SampleControlPoint} and {@link DifficultyControlPoint} entries. */
    protected override checkAlreadyExisting(time: number, point: ControlPoint): boolean {
        if (point instanceof SampleControlPoint) {
            const samplePoint = this.binarySearch(this.samplePoints, time);
            return point.isRedundant(samplePoint);
        } else if (point instanceof DifficultyControlPoint)
            return point.isRedundant(this.difficultyPointAt(time));
        else
            return super.checkAlreadyExisting(time, point);
    }

    /** Extends sorted list insertion to track {@link SampleControlPoint} and {@link DifficultyControlPoint} entries. */
    protected override controlPointAdded(controlPoint: ControlPoint) {
        if (controlPoint instanceof SampleControlPoint)
            addInPlace(this._samplePoints, controlPoint, sortedTime);
        else if (controlPoint instanceof DifficultyControlPoint)
            addInPlace(this._difficultyPoints, controlPoint, sortedTime);

        super.controlPointAdded(controlPoint);
    }

    /** Extends list removal to track {@link SampleControlPoint} and {@link DifficultyControlPoint} entries. */
    protected override controlPointRemoved(controlPoint: ControlPoint) {
        if (controlPoint instanceof SampleControlPoint)
            remove(this._samplePoints, controlPoint);
        else if (controlPoint instanceof DifficultyControlPoint)
            remove(this._difficultyPoints, controlPoint);

        super.controlPointRemoved(controlPoint);
    }
}

/** Strategy for selecting an index when binary searching a sorted list with duplicate timestamps. */
export enum EqualitySelection {
    /** Return the first matching index encountered during binary search. */
    firstFound,
    /** Return the lowest (earliest) index matching the target timestamp. */
    leftmost,
    /** Return the highest (latest) index matching the target timestamp. */
    rightmost
}
