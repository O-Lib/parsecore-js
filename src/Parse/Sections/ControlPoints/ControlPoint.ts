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

import type {ControlPointGroup} from "./ControlPointGroup";

/** Base class for timestamped control points that govern beatmap timing, difficulty, effects, or hit samples. */
export abstract class ControlPoint {
    /** Timestamp at which this control point takes effect, in milliseconds. */
    public time: number = 0;

    /**
     * Returns whether this control point introduces no change relative to an active preceding control point.
     *
     * @param controlPoint - Active preceding control point of the same category, or `undefined` if none exists.
     */
    public abstract isRedundant(controlPoint?: ControlPoint): boolean;

    /**
     * Associates this control point with a {@link ControlPointGroup}, synchronizing {@link time} to the group's timestamp.
     *
     * @param group - Control point group to attach to.
     */
    public attachGroup(group: ControlPointGroup): void {
        this.time = group.time;
    }

    /** Creates a copy of this control point using its runtime subclass constructor and {@link copyFrom}. */
    public clone(): ControlPoint {
        const cloned = new (this.constructor as new () => this)();
        cloned.copyFrom(this);

        return cloned;
    }

    /**
     * Copies the state of another control point into this instance.
     *
     * @param other - Source control point to copy values from.
     */
    public copyFrom(other: ControlPoint): void {
        this.time = other.time;
    }
}
