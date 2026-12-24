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

import {CircularArcProperties} from "./CircularArcProperties";
import {toF32, toInt} from "./ConvertNumber";
import {Vector2} from "./Vector2";

/** Maximum allowable radial deviation (in osu!pixels, `float32`) when approximating a circular arc as line segments. */
export const CIRCULAR_ARC_TOLERANCE = toF32(0.1);
const BEZIER_TOLERANCE = toF32(0.25);
const CATMULL_DETAIL = 50;

/** Returns a shallow copy of `controlPoints` as a piecewise-linear polyline. */
export function linearToPiecewiseLinear(controlPoints: Vector2[]): Vector2[] {
    const list: Vector2[] = [];

    for (const c of controlPoints)
        list.push(c);

    return list;
}

/**
 * Approximates a circular arc through three control points as a piecewise-linear polyline
 * within {@link CIRCULAR_ARC_TOLERANCE}.
 * Falls back to {@link bezierToPiecewiseLinear} when the control points are invalid or collinear.
 *
 * @param controlPoints - Control points defining the arc (expects 3 points for a valid arc).
 */
export function circularArcToPiecewiseLinear(controlPoints: Vector2[]): Vector2[] {
    const pr = new CircularArcProperties(controlPoints);

    if (!pr.isValid)
        return bezierToPiecewiseLinear(controlPoints);

    const rawPoints = pr.thetaRange / (2 * Math.acos(toF32(1 - toF32(CIRCULAR_ARC_TOLERANCE / pr.radius))));
    const amountPoints = toF32(2 * pr.radius) <= CIRCULAR_ARC_TOLERANCE || !Number.isFinite(rawPoints)
        ? 2
        : Math.max(2, toInt(Math.ceil(rawPoints)));

    const output: Vector2[] = [];

    for (let i = 0; i < amountPoints; i++) {
        const fract = i / (amountPoints - 1);
        const theta = pr.thetaStart + pr.direction * fract * pr.thetaRange;
        const o = new Vector2(Math.cos(theta), Math.sin(theta)).multiply(pr.radius);

        output.push(pr.centre.add(o));
    }

    return output;
}

/**
 * Approximates a Bezier curve defined by `controlPoints` as a piecewise-linear polyline
 * by evaluating it as a single-segment B-spline of degree `controlPoints.length - 1`.
 */
export function bezierToPiecewiseLinear(controlPoints: Vector2[]): Vector2[] {
    return bSplineToPiecewiseLinear(controlPoints, Math.max(1, controlPoints.length - 1));
}

/**
 * Approximates a B-spline curve of the given `degree` as a piecewise-linear polyline
 * by decomposing it into Bezier segments and adaptively flattening each segment until within tolerance.
 *
 * @param controlPoints - Control polygon vertices.
 * @param degree - Spline degree (clamped to at most `controlPoints.length - 1`).
 * @throws `RangeError` if `degree` is less than `1`.
 */
export function bSplineToPiecewiseLinear(controlPoints: Vector2[], degree: number): Vector2[] {
    if (degree < 1)
        throw new RangeError("Degree cannot be less than 1.");

    if (controlPoints.length < 2)
        return controlPoints.length === 0 ? [] : [controlPoints[0]];

    degree = Math.min(degree, controlPoints.length - 1);

    const output: Vector2[] = [];
    const pointLength = controlPoints.length - 1;

    let toFlatten: Vector2[][];
    ({beziers: toFlatten, degree} = bSplineToBezierInternal(controlPoints, degree));

    const freeBuffers: Vector2[][] = [];
    const subDivision1 = new Array<Vector2>(degree + 1);
    const subDivision2 = new Array<Vector2>(degree * 2 + 1);
    const leftChild = subDivision2;

    while (toFlatten.length > 0) {
        const parent = toFlatten.pop()!;

        if (bezierIsFlatEnough(parent)) {
            bezierApproximate(parent, output, subDivision1, subDivision2, degree + 1);
            freeBuffers.push(parent);
            continue;
        }

        const rightChild = freeBuffers.length > 0 ? freeBuffers.pop()! : new Array<Vector2>(degree + 1);
        bezierSubdivide(parent, leftChild, rightChild, subDivision1, degree + 1);

        for (let i = 0; i < degree + 1; ++i)
            parent[i] = leftChild[i];

        toFlatten.push(rightChild);
        toFlatten.push(parent);
    }

    output.push(controlPoints[pointLength]);
    return output;
}

/**
 * Approximates a legacy osu! Catmull-Rom spline as a piecewise-linear polyline using `float32` math,
 * subdividing each span between adjacent control points into 50 sub-segments.
 */
export function catmullToPiecewiseLinear(controlPoints: Vector2[]): Vector2[] {
    const list: Vector2[] = [];

    for (let i = 0; i < controlPoints.length - 1; i++) {
        const v1 = i > 0 ? controlPoints[i - 1] : controlPoints[i];
        const v2 = controlPoints[i];
        const v3 = i < controlPoints.length - 1 ? controlPoints[i + 1] : v2.add(v2).subtract(v1);
        const v4 = i < controlPoints.length - 2 ? controlPoints[i + 2] : v3.add(v3).subtract(v2);

        for (let c = 0; c < CATMULL_DETAIL; c++) {
            list.push(catmullFindPoint(v1, v2, v3, v4, toF32(c / CATMULL_DETAIL)));
            list.push(catmullFindPoint(v1, v2, v3, v4, toF32((c + 1) / CATMULL_DETAIL)));
        }
    }

    return list;
}

/**
 * Converts a B-spline control polygon into equivalent Bezier segments using Bohm's knot-insertion algorithm,
 * returning the segments in reverse order so they can be popped from a stack left-to-right.
 */
function bSplineToBezierInternal(controlPoints: Vector2[], degree: number): { beziers: Vector2[][], degree: number } {
    const list: Vector2[][] = [];
    degree = Math.min(degree, controlPoints.length - 1);

    const pointLength = controlPoints.length - 1;
    const points = controlPoints.map(p => new Vector2(p.x, p.y));

    if (degree === pointLength)
        list.push(points);
    else {
        for (let i = 0; i < pointLength - degree; i++) {
            const subBezier = new Array<Vector2>(degree + 1);
            subBezier[0] = points[i];

            for (let j = 0; j < degree - 1; j++) {
                subBezier[j + 1] = points[i + 1];

                for (let k = 1; k < degree - j; k++) {
                    const l = Math.min(k, pointLength - degree - i);
                    points[i + k] = points[i + k]
                        .multiply(l)
                        .add(points[i + k + 1])
                        .divide(l + 1);
                }
            }

            subBezier[degree] = points[i + 1];
            list.push(subBezier);
        }

        list.push(points.slice(pointLength - degree));
    }

    list.reverse();
    return {beziers: list, degree};
}

/**
 * Checks whether a Bezier control polygon is flat enough to approximate directly
 * by bounding the squared second finite differences against `4 * BEZIER_TOLERANCE^2`.
 */
function bezierIsFlatEnough(controlPoints: Vector2[]): boolean {
    for (let i = 1; i < controlPoints.length - 1; i++) {
        if (
            controlPoints[i - 1].subtract(controlPoints[i].multiply(2)).add(controlPoints[i + 1]).lengthSquared
            > toF32(toF32(BEZIER_TOLERANCE * BEZIER_TOLERANCE) * 4)
        )
            return false;
    }

    return true;
}

/**
 * Emits polyline vertices for an already-flat Bezier segment by performing one de Casteljau midpoint subdivision
 * and smoothing adjacent vertices with a `(0.25, 0.5, 0.25)` kernel.
 */
function bezierApproximate(
    controlPoints: Vector2[], output: Vector2[], subDivision1: Vector2[], subDivision2: Vector2[], count: number
): void {
    const l = subDivision2;
    const r = subDivision1;
    bezierSubdivide(controlPoints, l, r, subDivision1, count);

    for (let i = 0; i < count - 1; ++i)
        l[count + i] = r[i + 1];

    output.push(controlPoints[0]);

    for (let i = 1; i < count - 1; ++i) {
        const index = 2 * i;
        const p = l[index].multiply(2).add(l[index - 1]).add(l[index + 1]).multiply(toF32(0.25));

        output.push(p);
    }
}

/** Splits a Bezier segment at `t = 0.5` into left (`l`) and right (`r`) control polygons via de Casteljau's algorithm. */
function bezierSubdivide(
    controlPoints: Vector2[], l: Vector2[], r: Vector2[], subDivision: Vector2[], count: number
): void {
    const midPoints = subDivision;

    for (let i = 0; i < count; ++i)
        midPoints[i] = controlPoints[i];

    for (let i = 0; i < count; i++) {
        l[i] = midPoints[0];
        r[count - i - 1] = midPoints[count - i - 1];

        for (let j = 0; j < count - i - 1; j++)
            midPoints[j] = midPoints[j].add(midPoints[j + 1]).divide(2);
    }
}

/** Evaluates a 2D Catmull-Rom spline point at parameter `t` in `[0, 1]` using `float32` arithmetic. */
function catmullFindPoint(vec1: Vector2, vec2: Vector2, vec3: Vector2, vec4: Vector2, t: number): Vector2 {
    const t2 = toF32(t * t);
    const t3 = toF32(t * t2);

    return new Vector2(
        catmullPos(vec1.x, vec2.x, vec3.x, vec4.x, t, t2, t3),
        catmullPos(vec1.y, vec2.y, vec3.y, vec4.y, t, t2, t3)
    );
}

/** Evaluates the 1D cubic Catmull-Rom basis polynomial for four scalar control coordinates in `float32`. */
function catmullPos(p1: number, p2: number, p3: number, p4: number, t: number, t2: number, t3: number): number {
    const a = toF32(2 * p2);
    const b = toF32(toF32(-p1 + p3) * t);

    const c = toF32(
        toF32(toF32(toF32(toF32(2 * p1) - toF32(5 * p2)) + toF32(4 * p3)) - p4) * t2
    );

    const d = toF32(
        toF32(toF32(toF32(-p1 + toF32(3 * p2)) - toF32(3 * p3)) + p4) * t3
    );

    return toF32(0.5 * toF32(toF32(toF32(a + b) + c) + d));
}