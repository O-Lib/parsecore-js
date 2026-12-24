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
import {binarySearch} from "../../../Utils/Array";
import {CircularArcProperties} from "../../../Utils/CircularArcProperties";
import {toF32} from "../../../Utils/ConvertNumber";
import {clamp} from "../../../Utils/MathUtils";
import {
    bSplineToPiecewiseLinear,
    catmullToPiecewiseLinear,
    circularArcToPiecewiseLinear,
    linearToPiecewiseLinear
} from "../../../Utils/PathApproximator";
import {almostEquals} from "../../../Utils/Precision";
import {Vector2} from "../../../Utils/Vector2";
import {PathControlPoint} from "./PathControlPoint";
import {PathType} from "./PathType";

/** Piecewise-linear approximation of a multi-segment slider curve, supporting lazy length calculation, expected-distance trimming/extension, and normalized position sampling. */
export class SliderPath {
    private readonly _cumulativeLength: number[] = [];
    private readonly _calculatedPath: Vector2[] = [];
    private _optimisedLength: number = 0;
    private _optimiseCatmull: boolean = false;
    private _calculatedLength: number = 0;
    private _valid: boolean = false;
    private _expectedDistance?: number;

    /**
     * Ordered control points defining the slider curve segments.
     * Call {@link invalidate} after mutating this array directly.
     */
    public readonly controlPoints: PathControlPoint[] = [];

    /** Creates an empty slider path with no control points. */
    constructor();
    /**
     * Creates a slider path from prebuilt {@link PathControlPoint} instances.
     *
     * @param controlPoints - Control points defining one or more curve segments.
     * @param expectedDistance - Optional target curve length in osu!pixels used to trim or extend the final segment.
     */
    constructor(controlPoints: PathControlPoint[], expectedDistance?: number);
    /**
     * Creates a single-segment slider path from raw vertex coordinates and a shared {@link PathType}.
     *
     * @param controlPoints - Vertex positions relative to the slider head, in osu!pixels.
     * @param type - Curve interpolation type assigned to the first control point.
     * @param expectedDistance - Optional target curve length in osu!pixels used to trim or extend the final segment.
     */
    constructor(controlPoints: Vector2[], type: PathType, expectedDistance?: number);
    constructor(controlPoints?: PathControlPoint[] | Vector2[], a?: PathType | number, b?: number) {
        if (!controlPoints)
            return;

        if (a instanceof PathType) {
            this.controlPoints = (controlPoints as Vector2[]).map(
                (c, i) => new PathControlPoint(c, i === 0 ? a : undefined)
            );
            this.expectedDistance = b;
        } else {
            this.controlPoints.push(...(controlPoints as PathControlPoint[]));
            this.expectedDistance = a as number | undefined;
        }
    }

    /**
     * Target length of the slider path in osu!pixels, or `undefined` to use the natural approximated length.
     * Changing this value invalidates the cached path geometry.
     */
    public get expectedDistance(): number | undefined {
        return this._expectedDistance;
    }

    public set expectedDistance(value: number | undefined) {
        if (this._expectedDistance === value)
            return;

        this._expectedDistance = value;
        this.invalidate();
    }

    /** Total calculated length of the slider path in osu!pixels, lazily rebuilding the approximation if invalidated. */
    public get distance(): number {
        this.ensureValid();
        return this._cumulativeLength.length === 0 ? 0 : this._cumulativeLength.at(-1)!;
    }

    /**
     * Whether Catmull-Rom segments collapse vertices within 6 osu!pixels while preserving removed arc length
     * to match legacy osu! slider optimization. Changing this value invalidates the cached path.
     */
    public get optimiseCatmull(): boolean {
        return this._optimiseCatmull;
    }

    public set optimiseCatmull(value: boolean) {
        this._optimiseCatmull = value;
        this.invalidate();
    }

    /**
     * Samples the slider curve at a normalized progress value, returning coordinates relative to the slider origin.
     *
     * @param progress - Normalized distance along the path, clamped to `[0, 1]`.
     */
    public positionAt(progress: number): Vector2 {
        this.ensureValid();
        const d = this.progressToDistance(progress);

        return this.interpolateVertices(this.indexOfDistance(d), d);
    }

    /** Marks the cached path vertices and cumulative lengths as stale so they are recomputed on the next query. */
    public invalidate(): void {
        this._valid = false;
    }

    /**
     * Approximates a single curve segment into piecewise-linear vertices according to its {@link PathType}.
     * Perfect curves fall back to B-spline approximation if they do not have 3 valid points or require 1000+ subdivisions;
     * Catmull segments optionally apply legacy vertex decimation when {@link optimiseCatmull} is enabled.
     */
    private calculateSubPath(subControlPoints: Vector2[], type: PathType): Vector2[] {
        switch (type.type) {
            case SplineType.Linear:
                return linearToPiecewiseLinear(subControlPoints);

            case SplineType.PerfectCurve: {
                if (subControlPoints.length !== 3)
                    break;

                const circularArcProperties = new CircularArcProperties(subControlPoints);

                if (!circularArcProperties.isValid)
                    break;

                let subPoints = 2;
                if (toF32(2 * circularArcProperties.radius) > toF32(0.1)) {
                    const rawPoints = circularArcProperties.thetaRange /
                        (2 * Math.acos(toF32(1 - toF32(toF32(0.1) / circularArcProperties.radius))));

                    if (!Number.isFinite(rawPoints))
                        break;

                    subPoints = Math.max(2, Math.ceil(rawPoints));
                }

                if (subPoints >= 1000)
                    break;

                const subPath = circularArcToPiecewiseLinear(subControlPoints);

                if (subPath.length === 0)
                    break;

                return subPath;
            }

            case SplineType.Catmull: {
                const subPath = catmullToPiecewiseLinear(subControlPoints);

                if (!this.optimiseCatmull)
                    return subPath;

                const optimisedPath: Vector2[] = [];
                let lastStart: Vector2 | undefined;
                let lengthRemovedSinceStart = 0;

                for (let i = 0; i < subPath.length; i++) {
                    if (lastStart === undefined) {
                        optimisedPath.push(subPath[i]);
                        lastStart = subPath[i];
                        continue;
                    }

                    debugAssert(i > 0);

                    const distFromStart = lastStart.distance(subPath[i]);
                    lengthRemovedSinceStart += subPath[i - 1].distance(subPath[i]);

                    if (distFromStart > 6 || (i + 1) % 100 === 0 || i === subPath.length - 1) {
                        optimisedPath.push(subPath[i]);
                        this._optimisedLength += lengthRemovedSinceStart - distFromStart;
                        lastStart = undefined;
                        lengthRemovedSinceStart = 0;
                    }
                }

                return optimisedPath;
            }
        }

        return bSplineToPiecewiseLinear(subControlPoints, type.degree ?? subControlPoints.length);
    }

    /** Splits {@link controlPoints} at each typed anchor, approximates each segment, and stitches vertices without duplicating joins. */
    private calculatePath(): void {
        this._calculatedPath.length = 0;
        this._optimisedLength = 0;

        if (!this.controlPoints)
            return;

        const vertices = new Array<Vector2>(this.controlPoints.length);

        for (let i = 0; i < this.controlPoints.length; i++)
            vertices[i] = this.controlPoints[i].position;

        let start = 0;

        for (let i = 0; i < this.controlPoints.length; i++) {
            if (this.controlPoints[i].type === undefined && i < this.controlPoints.length - 1)
                continue;

            const segmentVertices = vertices.slice(start, i + 1);
            const segmentType = this.controlPoints[start].type ?? PathType.linear;

            if (segmentVertices.length === 1)
                this._calculatedPath.push(segmentVertices[0]);
            else if (segmentVertices.length > 1) {
                const subPath = this.calculateSubPath(segmentVertices, segmentType);
                const skipFirst = this._calculatedPath.length > 0
                    && subPath.length > 0
                    && this._calculatedPath.at(-1)!.equals(subPath[0]);

                for (let j = skipFirst ? 1 : 0; j < subPath.length; j++)
                    this._calculatedPath.push(subPath[j]);
            }

            start = i;
        }
    }

    /**
     * Computes cumulative segment distances along `_calculatedPath` and trims or extends the final vertex
     * (using a `float32` distance delta) so total length matches {@link expectedDistance} when set.
     */
    private calculateLength(): void {
        this._calculatedLength = this._optimisedLength;
        this._cumulativeLength.length = 0;
        this._cumulativeLength.push(0);

        for (let i = 0; i < this._calculatedPath.length - 1; i++) {
            const difference = this._calculatedPath[i + 1].subtract(this._calculatedPath[i]);
            this._calculatedLength += difference.length;
            this._cumulativeLength.push(this._calculatedLength);
        }

        if (this.expectedDistance !== undefined && this._calculatedLength !== this.expectedDistance) {
            if (
                this._calculatedPath.length >= 2
                && this._calculatedPath.at(-1)!.equals(this._calculatedPath.at(-2)!)
                && this.expectedDistance > this._calculatedLength
            ) {
                this._cumulativeLength.push(this._calculatedLength);
                return;
            }

            this._cumulativeLength.pop();

            let pathEndIndex = this._calculatedPath.length - 1;

            if (this._calculatedLength > this.expectedDistance) {
                while (
                    this._cumulativeLength.length > 0
                    && this._cumulativeLength.at(-1)! >= this.expectedDistance
                    ) {
                    this._cumulativeLength.pop();
                    this._calculatedPath.pop();
                    pathEndIndex--;
                }
            }

            if (pathEndIndex <= 0) {
                this._cumulativeLength.push(0);
                return;
            }

            const direction = this._calculatedPath[pathEndIndex]
                .subtract(this._calculatedPath[pathEndIndex - 1])
                .normalized();

            this._calculatedPath[pathEndIndex] = this._calculatedPath[pathEndIndex - 1]
                .add(direction.multiply(toF32(this.expectedDistance - this._cumulativeLength.at(-1)!)));

            this._cumulativeLength.push(this.expectedDistance);
        }
    }

    private progressToDistance(progress: number): number {
        return clamp(progress, 0, 1) * this.distance;
    }

    /** Binary-searches `_cumulativeLength` for the vertex index whose cumulative distance is at least `d`. */
    private indexOfDistance(d: number): number {
        let i = binarySearch(this._cumulativeLength, d, (a, b) => a - b);

        if (i < 0)
            i = ~i;

        return i;
    }

    /** Linearly interpolates between adjacent approximated vertices `i - 1` and `i` at cumulative distance `d`. */
    private interpolateVertices(i: number, d: number): Vector2 {
        if (this._calculatedPath.length === 0)
            return Vector2.zero;

        if (i <= 0)
            return this._calculatedPath[0];

        if (i >= this._calculatedPath.length)
            return this._calculatedPath.at(-1)!;

        const p0 = this._calculatedPath[i - 1];
        const p1 = this._calculatedPath[i];
        const d0 = this._cumulativeLength[i - 1];
        const d1 = this._cumulativeLength[i];

        if (almostEquals(d0, d1))
            return p0;

        const w = (d - d0) / (d1 - d0);

        return p0.add(p1.subtract(p0).multiply(w));
    }

    private ensureValid(): void {
        if (this._valid)
            return;

        this.calculatePath();
        this.calculateLength();
        this._valid = true;
    }
}

function debugAssert(condition: boolean, message = "Assertion failed"): asserts condition {
    if (!condition) {
        throw new Error(message);
    }
}