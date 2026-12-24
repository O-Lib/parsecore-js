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

import {remove} from "../../../Utils/Array";
import type {ControlPoint} from "./ControlPoint";

/** Groups control points of distinct types that share the same timestamp. */
export class ControlPointGroup {
    /** Control points attached to this group, at most one per runtime control point class. */
    public controlPoints: ControlPoint[] = [];

    /**
     * Creates an empty control point group at the given timestamp.
     *
     * @param time - Timestamp shared by all control points in this group, in milliseconds.
     */
    constructor(public time: number) {
    }

    /**
     * Attaches a control point to this group, replacing any existing control point of the same runtime class.
     *
     * @param controlPoint - Control point to insert.
     * @returns The replaced control point of the same class, or `undefined` if none existed.
     */
    public add(controlPoint: ControlPoint): ControlPoint | undefined {
        const cp = this.controlPoints.find(
            (p) => p.constructor === controlPoint.constructor
        );

        if (cp !== undefined)
            remove(this.controlPoints, cp);

        controlPoint.attachGroup(this);
        this.controlPoints.push(controlPoint);

        return cp
    }
}
