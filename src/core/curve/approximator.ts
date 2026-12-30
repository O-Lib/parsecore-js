// MIT License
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
//

import {approxEqualF32, length} from "../math";
import {type CurveScratch, ensureF32, ensurePointCapacity, type PointBuffer, pushPoint} from "./scratch-pool";

/** Maximum chord-to-arc sagitta error in osu!px (`PathApproximator.CIRCULAR_ARC_TOLERANCE`). */
const ARC_TOLERANCE = Math.fround(0.1);
/** Flatness tolerance in osu!px for adaptive Bézier subdivision (`PathApproximator.BEZIER_TOLERANCE`). */
const BEZIER_TOLERANCE = Math.fround(0.25);
/** Squared second-difference flatness threshold (`4 * BEZIER_TOLERANCE^2`) in float32. */
const BEZIER_FLAT_LIMIT = Math.fround(Math.fround(BEZIER_TOLERANCE * BEZIER_TOLERANCE) * 4);
/** Fixed subdivision steps per Catmull-Rom span (matches osu! C# `CATMULL_DETAIL`). */
const CATMULL_DETAIL = 50;
const QUARTER_F32 = Math.fround(0.25);

/**
 * Appends `count` piecewise-linear control points directly from `source` into `out`.
 *
 * @param source - Flat interleaved float32 XY coordinates (`[x0, y0, x1, y1, ...]`).
 * @param offset - Starting float index in `source` (`firstPointIndex * 2`).
 * @param count - Number of 2D points to copy.
 * @param out - Destination buffer appended to in place.
 */
export function approximateLinear(source: Float32Array, offset: number, count: number, out: PointBuffer): void {
    ensurePointCapacity(out, out.count + count);

    const dst = out.data;
    let dstIndex = out.count * 2;
    const end = offset + count * 2;

    for (let i = offset; i < end; i += 2) {
        dst[dstIndex++] = source[i];
        dst[dstIndex++] = source[i + 1];
    }

    out.count += count;
}

/**
 * Approximates the circular arc passing through three points `A -> B -> C` and appends
 * the resulting polyline vertices into `out`, matching osu! C# `PathApproximator.ApproximateCircularArc`.
 *
 * @param ax - Start point X (osu!px).
 * @param ay - Start point Y (osu!px).
 * @param bx - Pass-through midpoint X (osu!px).
 * @param by - Pass-through midpoint Y (osu!px).
 * @param cx - End point X (osu!px).
 * @param cy - End point Y (osu!px).
 * @param out - Destination buffer appended to when approximation succeeds.
 * @param maxSubPoints - Exclusive upper bound on generated vertices before falling back.
 * @returns `true` if a valid arc was emitted; `false` when points are collinear, degenerate,
 * or require at least `maxSubPoints` vertices (caller should fall back to B-spline).
 */
export function approximateArc(
    ax: number, ay: number, bx: number, by: number, cx: number, cy: number,
    out: PointBuffer, maxSubPoints = 1000
): boolean {
    // Reject degenerate collinear triplets via the float32 2D cross product (B - A) x (C - A).
    const cross = Math.fround(
        Math.fround(Math.fround(by - ay) * Math.fround(cx - ax)) -
        Math.fround(Math.fround(bx - ax) * Math.fround(cy - ay))
    );

    if (approxEqualF32(0, cross))
        return false;

    // Solve the circumcenter of triangle ABC in float32 to preserve C# `Vector2` rounding parity.
    const bSubCy = Math.fround(by - cy);
    const cSubAy = Math.fround(cy - ay);
    const aSubBy = Math.fround(ay - by);
    const cSubBx = Math.fround(cx - bx);
    const aSubCx = Math.fround(ax - cx);
    const bSubAx = Math.fround(bx - ax);

    const d = Math.fround(
        2 * Math.fround(
            Math.fround(Math.fround(ax * bSubCy) + Math.fround(bx * cSubAy)) + Math.fround(cx * aSubBy)
        )
    );

    const aSq = Math.fround(Math.fround(ax * ax) + Math.fround(ay * ay));
    const bSq = Math.fround(Math.fround(bx * bx) + Math.fround(by * by));
    const cSq = Math.fround(Math.fround(cx * cx) + Math.fround(cy * cy));

    const centreX = Math.fround(
        Math.fround(
            Math.fround(Math.fround(aSq * bSubCy) + Math.fround(bSq * cSubAy)) + Math.fround(cSq * aSubBy)
        ) / d
    );
    const centreY = Math.fround(
        Math.fround(
            Math.fround(Math.fround(aSq * cSubBx) + Math.fround(bSq * aSubCx)) + Math.fround(cSq * bSubAx)
        ) / d
    );

    // Compute polar angles for endpoints A and C relative to the circumcenter.
    const dAx = Math.fround(ax - centreX);
    const dAy = Math.fround(ay - centreY);
    const dCx = Math.fround(cx - centreX);
    const dCy = Math.fround(cy - centreY);

    const radius = length(dAx, dAy);
    const thetaStart = Math.atan2(dAy, dAx);
    let thetaEnd = Math.atan2(dCy, dCx);

    while (thetaEnd < thetaStart) {
        thetaEnd += 2 * Math.PI;
    }

    // Orient sweep direction (+1 or -1) using the side of chord AC on which B lies.
    let direction = 1;
    let thetaRange = thetaEnd - thetaStart;

    const orthoX = Math.fround(cy - ay);
    const orthoY = Math.fround(-Math.fround(cx - ax));
    const dot = Math.fround(
        Math.fround(orthoX * Math.fround(bx - ax)) + Math.fround(orthoY * Math.fround(by - ay))
    );

    if (dot < 0) {
        direction = -1;
        thetaRange = 2 * Math.PI - thetaRange;
    }

    // Derive vertex count so chord sagitta error stays within ARC_TOLERANCE (0.1 osu!px).
    let amountPoints = 2;
    if (Math.fround(2 * radius) > ARC_TOLERANCE) {
        const rawPoints = thetaRange / (2 * Math.acos(Math.fround(1 - Math.fround(ARC_TOLERANCE / radius))));

        if (!Number.isFinite(rawPoints))
            return false;

        amountPoints = Math.max(2, Math.ceil(rawPoints) | 0);
    }

    if (amountPoints >= maxSubPoints)
        return false;

    // Uniformly sample the arc from A to C; cos/sin are rounded to float32 before scaling by radius.
    ensurePointCapacity(out, out.count + amountPoints);

    const dst = out.data;
    let dstIndex = out.count * 2;
    const denom = amountPoints - 1;

    for (let i = 0; i < amountPoints; i++) {
        const fract = i / denom;
        const theta = thetaStart + direction * fract * thetaRange;
        const ox = Math.fround(Math.fround(Math.cos(theta)) * radius);
        const oy = Math.fround(Math.fround(Math.sin(theta)) * radius);

        dst[dstIndex++] = Math.fround(centreX + ox);
        dst[dstIndex++] = Math.fround(centreY + oy);
    }

    out.count += amountPoints;
    return true;
}

/**
 * Approximates an open uniform B-spline (or a single Bézier curve when
 * `requestedDegree >= count - 1`) via Boehm decomposition and adaptive de Casteljau
 * subdivision, matching osu! C# `PathApproximator.ApproximateBSpline`.
 *
 * @param source - Flat interleaved float32 XY control points.
 * @param offset - Starting float index in `source` (`firstPointIndex * 2`).
 * @param count - Number of control points in the spline.
 * @param requestedDegree - Requested polynomial degree (must be `>= 1`; clamped to `count - 1`).
 * @param out - Destination buffer appended with polyline vertices.
 * @param scratch - Reusable workspace buffers for decomposition and iterative DFS.
 */
export function approximateBSpline(
    source: Float32Array,
    offset: number,
    count: number,
    requestedDegree: number,
    out: PointBuffer,
    scratch: CurveScratch
): void {
    if (requestedDegree < 1)
        throw new RangeError("Spline degree cannot be less than 1.");

    if (count === 0)
        return;
    if (count === 1) {
        pushPoint(out, source[offset], source[offset + 1]);
        return;
    }

    const pointLength = count - 1;
    const degree = Math.min(requestedDegree, pointLength);
    const n = degree + 1;
    const stride = n * 2;

    // `sub1` holds one n-point Bézier half; `sub2` holds up to (2*degree + 1) concatenated points during emission.
    scratch.sub1 = ensureF32(scratch.sub1, stride);
    scratch.sub2 = ensureF32(scratch.sub2, (degree * 2 + 1) * 2);

    // Decompose into Bézier frames pushed in reverse order so frame 0 sits on top of the LIFO stack.
    let stackCount = decomposeBSplineToStack(source, offset, count, degree, scratch);
    const sub1 = scratch.sub1;
    const sub2 = scratch.sub2;

    // Iterative depth-first subdivision: emit flat segments left-to-right, splitting curved ones in half.
    while (stackCount > 0) {
        const parentOff = (stackCount - 1) * stride;
        const stack = scratch.stack;

        if (isBezierFlat(stack, parentOff, n)) {
            emitFlatBezier(stack, parentOff, n, sub1, sub2, out);
            stackCount--;
            continue;
        }

        const nextCount = stackCount + 1;
        if (nextCount * stride > scratch.stack.length)
            scratch.stack = ensureF32(scratch.stack, nextCount * stride);

        const stk = scratch.stack;
        const rightOff = parentOff;
        const leftOff = stackCount * stride;

        // Place right half beneath left half on the stack so the left half is visited first.
        subdivideBezier(stk, parentOff, sub2, sub1, n);

        for (let i = 0; i < stride; i++) {
            stk[rightOff + i] = sub1[i];
            stk[leftOff + i] = sub2[i];
        }

        stackCount = nextCount;
    }

    // `emitFlatBezier` omits each subcurve's endpoint to avoid duplicate joins, so append the final anchor.
    const lastIndex = offset + pointLength * 2;
    pushPoint(out, source[lastIndex], source[lastIndex + 1]);
}

/**
 * Approximates an osu! legacy Catmull-Rom spline into `out`, emitting `CATMULL_DETAIL`
 * line segments (`2 * CATMULL_DETAIL` vertices) per span to match osu! C#
 * `PathApproximator.ApproximateCatmull`.
 *
 * @param source - Flat interleaved float32 XY control points.
 * @param offset - Starting float index in `source` (`firstPointIndex * 2`).
 * @param count - Number of control points.
 * @param out - Destination buffer appended with polyline vertices.
 */
export function approximateCatmull(source: Float32Array, offset: number, count: number, out: PointBuffer): void {
    if (count < 2) {
        if (count === 1)
            pushPoint(out, source[offset], source[offset + 1]);

        return;
    }

    const spans = count - 1;
    ensurePointCapacity(out, out.count + spans * CATMULL_DETAIL * 2);

    const dst = out.data;
    let dstIndex = out.count * 2;

    for (let i = 0; i < spans; i++) {
        // Clamp the leading phantom point (v1 = v2 at i === 0) and linearly extrapolate the trailing phantom point.
        const i2 = offset + i * 2;
        const i1 = i > 0 ? i2 - 2 : i2;
        const i3 = i2 + 2;

        const v1x = source[i1];
        const v1y = source[i1 + 1];
        const v2x = source[i2];
        const v2y = source[i2 + 1];
        const v3x = source[i3];
        const v3y = source[i3 + 1];

        let v4x: number;
        let v4y: number;
        if (i < count - 2) {
            v4x = source[i3 + 2];
            v4y = source[i3 + 3];
        } else {
            v4x = Math.fround(Math.fround(v3x + v3x) - v2x);
            v4y = Math.fround(Math.fround(v3y + v3y) - v2y);
        }

        // Emit explicit (t0, t1) pairs per step to preserve osu!'s exact vertex sequence (and compaction indices).
        for (let c = 0; c < CATMULL_DETAIL; c++) {
            const t0 = Math.fround(c / CATMULL_DETAIL);
            const t0_2 = Math.fround(t0 * t0);
            const t0_3 = Math.fround(t0 * t0_2);
            dst[dstIndex++] = catmullAxis(v1x, v2x, v3x, v4x, t0, t0_2, t0_3);
            dst[dstIndex++] = catmullAxis(v1y, v2y, v3y, v4y, t0, t0_2, t0_3);

            const t1 = Math.fround((c + 1) / CATMULL_DETAIL);
            const t1_2 = Math.fround(t1 * t1);
            const t1_3 = Math.fround(t1 * t1_2);

            dst[dstIndex++] = catmullAxis(v1x, v2x, v3x, v4x, t1, t1_2, t1_3);
            dst[dstIndex++] = catmullAxis(v1y, v2y, v3y, v4y, t1, t1_2, t1_3);
        }
    }

    out.count += spans * CATMULL_DETAIL * 2;
}

/**
 * Decomposes a B-spline into `count - degree` Bézier control polygons written into
 * `scratch.stack` in reverse segment order (segment 0 at the top of the stack).
 *
 * @returns Number of Bézier frames pushed onto `scratch.stack`.
 */
function decomposeBSplineToStack(
    source: Float32Array, offset: number, count: number, degree: number, scratch: CurveScratch
): number {
    const pointLength = count - 1;
    const n = degree + 1;
    const stride = n * 2;
    const segCount = pointLength - degree + 1;

    scratch.stack = ensureF32(scratch.stack, segCount * stride);
    const stk = scratch.stack;

    // Fast path: when degree equals count - 1, the B-spline is already a single Bézier curve.
    if (degree === pointLength) {
        for (let i = 0; i < stride; i++)
            stk[i] = source[offset + i];

        return 1;
    }

    // Copy control points into `scratch.work` for in-place Boehm knot insertion.
    const work = ensureF32(scratch.work, count * 2);
    scratch.work = work;

    for (let i = 0; i < count * 2; i++)
        work[i] = source[offset + i];

    for (let i = 0; i < pointLength - degree; i++) {
        // Store earlier segments at higher stack offsets so popping traverses segments in forward order.
        const frameOff = (segCount - 1 - i) * stride;
        stk[frameOff] = work[i * 2];
        stk[frameOff + 1] = work[i * 2 + 1];

        for (let j = 0; j < degree - 1; j++) {
            stk[frameOff + (j + 1) * 2] = work[(i + 1) * 2];
            stk[frameOff + (j + 1) * 2 + 1] = work[(i + 1) * 2 + 1];

            for (let k = 1; k < degree - j; k++) {
                const l = Math.min(k, pointLength - degree - i);
                const lF32 = Math.fround(l);
                const denom = Math.fround(l + 1);
                const cur = (i + k) * 2;
                const nxt = cur + 2;

                work[cur] = Math.fround(Math.fround(Math.fround(work[cur] * lF32) + work[nxt]) / denom);
                work[cur + 1] = Math.fround(Math.fround(Math.fround(work[cur + 1] * lF32) + work[nxt + 1]) / denom);
            }
        }

        stk[frameOff + degree * 2] = work[(i + 1) * 2];
        stk[frameOff + degree * 2 + 1] = work[(i + 1) * 2 + 1];
    }

    // The remaining refined control points form the final Bézier segment at stack bottom (offset 0).
    const tailSource = (pointLength - degree) * 2;
    for (let i = 0; i < stride; i++)
        stk[i] = work[tailSource + i];

    return segCount;
}

/**
 * Tests whether an `n`-point Bézier control polygon at `buf[off..]` satisfies osu!'s
 * flatness condition: `|P_{i-1} - 2*P_i + P_{i+1}|^2 <= 4 * BEZIER_TOLERANCE^2` for all
 * interior control points, evaluated in float32.
 */
function isBezierFlat(buf: Float32Array, off: number, n: number): boolean {
    for (let i = 1; i < n - 1; i++) {
        const prev = off + (i - 1) * 2;
        const cur = off + i * 2;
        const next = off + (i + 1) * 2;

        const dx = Math.fround(Math.fround(buf[prev] - Math.fround(buf[cur] * 2)) + buf[next]);
        const dy = Math.fround(Math.fround(buf[prev + 1] - Math.fround(buf[cur + 1] * 2)) + buf[next + 1]);

        const lenSq = Math.fround(Math.fround(dx * dx) + Math.fround(dy * dy));
        if (lenSq > BEZIER_FLAT_LIMIT)
            return false;
    }

    return true;
}

/**
 * Splits an `n`-point Bézier polygon at `t = 0.5` using de Casteljau's algorithm in float32,
 * writing the left half into `leftOut` and the right half into `rightOut`.
 */
function subdivideBezier(
    source: Float32Array, sourceOff: number, leftOut: Float32Array, rightOut: Float32Array, n: number
): void {
    for (let i = 0; i < n * 2; i++)
        rightOut[i] = source[sourceOff + i];

    for (let i = 0; i < n; i++) {
        leftOut[i * 2] = rightOut[0];
        leftOut[i * 2 + 1] = rightOut[1];

        for (let j = 0; j < n - i - 1; j++) {
            const a = j * 2;
            const b = a + 2;

            rightOut[a] = Math.fround(Math.fround(rightOut[a] + rightOut[b]) / 2);
            rightOut[a + 1] = Math.fround(Math.fround(rightOut[a + 1] + rightOut[b + 1]) / 2);
        }
    }
}

/**
 * Emits polyline vertices for a Bézier segment that passed {@link isBezierFlat} by performing
 * one final midpoint split and applying osu!'s `(1/4, 1/2, 1/4)` smoothing kernel.
 * Intentionally omits the segment's final endpoint so adjacent subcurves join without duplicates.
 */
function emitFlatBezier(
    source: Float32Array, sourceOff: number, n: number, sub1: Float32Array, sub2: Float32Array, out: PointBuffer
): void {
    subdivideBezier(source, sourceOff, sub2, sub1, n);

    // Concatenate left half (sub2[0..n-1]) and right half tail (sub1[1..n-1]) into sub2[0..2n-2].
    for (let i = 0; i < n - 1; i++) {
        sub2[(n + i) * 2] = sub1[(i + 1) * 2];
        sub2[(n + i) * 2 + 1] = sub1[(i + 1) * 2 + 1];
    }

    pushPoint(out, source[sourceOff], source[sourceOff + 1]);

    // Emit smoothed interior points at even indices `2 * i` using 0.25 * (P_{k-1} + 2*P_k + P_{k+1}).
    for (let i = 1; i < n - 1; i++) {
        const index = i * 4;
        const px = Math.fround(
            Math.fround(Math.fround(Math.fround(sub2[index] * 2) + sub2[index - 2]) + sub2[index + 2]) * QUARTER_F32
        );
        const py = Math.fround(
            Math.fround(Math.fround(Math.fround(sub2[index + 1] * 2) + sub2[index - 1]) + sub2[index + 3]) * QUARTER_F32
        );

        pushPoint(out, px, py);
    }
}

/**
 * Evaluates a single coordinate axis of the cubic Catmull-Rom polynomial at `t` using
 * step-by-step `Math.fround` calls to match osu! C# `float` evaluation order.
 */
function catmullAxis(p1: number, p2: number, p3: number, p4: number, t: number, t2: number, t3: number): number {
    const a = Math.fround(2 * p2);
    const b = Math.fround(Math.fround(-p1 + p3) * t);
    const c = Math.fround(
        Math.fround(
            Math.fround(Math.fround(Math.fround(2 * p1) - Math.fround(5 * p2)) + Math.fround(4 * p3)) - p4
        ) * t2
    );
    const d = Math.fround(
        Math.fround(Math.fround(Math.fround(-p1 + Math.fround(3 * p2)) - Math.fround(3 * p3)) + p4) * t3
    );

    return Math.fround(0.5 * Math.fround(Math.fround(Math.fround(a + b) + c) + d));
}