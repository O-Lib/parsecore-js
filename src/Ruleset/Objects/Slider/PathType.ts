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

import {SplineType} from "../../../Enums/SplineType";

/** Immutable descriptor of a slider curve interpolation algorithm and optional B-spline degree. */
export class PathType {
    /** Centripetal Catmull-Rom spline curve type. */
    public static readonly catmull = new PathType(SplineType.Catmull);
    /** Arbitrary-order Bezier (unbounded B-spline) curve type. */
    public static readonly bezier = new PathType(SplineType.BSpline);
    /** Piecewise linear curve connecting control points with straight segments. */
    public static readonly linear = new PathType(SplineType.Linear);
    /** Three-point circular arc curve type. */
    public static readonly perfect_curve = new PathType(SplineType.PerfectCurve);

    /**
     * Creates and freezes a slider path type descriptor.
     *
     * @param type - Spline interpolation algorithm to use.
     * @param degree - Optional polynomial degree for B-spline curves (`undefined` uses the full segment point count).
     */
    constructor(
        public readonly type: SplineType,
        public degree?: number
    ) {
        Object.freeze(this);
    }

    /**
     * Creates a B-spline {@link PathType} with an explicit polynomial degree.
     *
     * @param degree - Positive B-spline degree.
     * @throws If `degree` is less than or equal to zero.
     */
    public static bSpline(degree: number): PathType {
        if (degree <= 0)
            throw new RangeError("Degree cannot be less or equal zero.");

        return new PathType(SplineType.BSpline, degree);
    }

    /** Checks whether another path type has the same {@link type} and {@link degree}. */
    public equals(other: PathType): boolean {
        return this.type === other.type && this.degree === other.degree;
    }
}