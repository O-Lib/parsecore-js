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

import {approxEqual, clamp, distance, length} from "../math";
import {lowerBound} from "../search";
import {type CurveAnchor, CurveType, type SliderObject} from "../types";
import {approximateArc, approximateBSpline, approximateCatmull, approximateLinear} from "./approximator";
import {getCurveScratch, type PointBuffer, pushPoint, resetPointBuffer} from "./scratch-pool";

/**
 * Immutable arc-length-parameterized polyline produced from a slider's control anchors.
 */
export interface BakedCurve {
    /** Interleaved float32 polyline vertices (`length === pointCount * 2`), relative to slider head. */
    readonly xy: Float32Array;
    /** Monotonic cumulative arc length (osu!px, float64) at each vertex for binary-search sampling. */
    readonly cumulativeLen: Float64Array;
    /** Number of vertices stored in {@link xy}. */
    readonly pointCount: number;
    /** Final arc length of the baked path in osu!px (trimmed or extended to `expectedDistance` when provided). */
    readonly distance: number;
}

/**
 * Mutable 2D coordinate target passed to sampling helpers to avoid object allocations.
 */
export interface Point2D {
    /** X coordinate in osu!px. */
    x: number;
    /** Y coordinate in osu!px. */
    y: number;
}

const EMPTY_CURVE: BakedCurve = {
    xy: new Float32Array(0),
    cumulativeLen: new Float64Array(0),
    pointCount: 0,
    distance: 0
};

// WeakMap caches keyed by SliderObject identity for each (optimiseCatmull, flipY) variant so GC can reclaim beatmaps.
const optimisedCache = new WeakMap<SliderObject, BakedCurve>();
const optimisedCacheFlipY = new WeakMap<SliderObject, BakedCurve>();
const rawCache = new WeakMap<SliderObject, BakedCurve>();
const rawCacheFlipY = new WeakMap<SliderObject, BakedCurve>();

/**
 * Returns the cached {@link BakedCurve} for `slider`, baking and caching it on first access
 * for the requested `(optimiseCatmull, flipY)` configuration.
 *
 * @param slider - Slider hit object whose anchors and expected distance define the path.
 * @param optimiseCatmull - Whether to apply osu!'s legacy Catmull-Rom vertex compaction.
 * @param flipY - When `true`, negates anchor Y coordinates in float32 (used for Hard Rock inversion).
 * @returns The baked arc-length-parameterized curve.
 */
export function getSliderCurve(slider: SliderObject, optimiseCatmull: boolean, flipY = false): BakedCurve {
    const cache = optimiseCatmull
        ? (flipY ? optimisedCacheFlipY : optimisedCache)
        : (flipY ? rawCacheFlipY : rawCache);

    let baked = cache.get(slider);
    if (baked === undefined) {
        baked = bakeCurve(slider.anchors, slider.expectedDistance, optimiseCatmull, flipY);
        cache.set(slider, baked);
    }

    return baked;
}

/**
 * Approximates a sequence of slider control anchors into an arc-length-parameterized
 * {@link BakedCurve}, matching osu! C# `SliderPath.calculatePath` and `calculateLength`.
 *
 * @param anchors - Slider control points (relative to slider head); anchors with a defined `curve` start a new segment.
 * @param expectedDistance - Target pixel length from the `.osu` file, or `undefined` to keep raw length.
 * @param optimiseCatmull - Whether to compact Catmull-Rom segments before measuring cumulative length.
 * @param flipY - When `true`, negates anchor Y coordinates in float32 before approximation.
 * @returns The finalized {@link BakedCurve}.
 */
export function bakeCurve(
    anchors: readonly CurveAnchor[], expectedDistance: number | undefined, optimiseCatmull: boolean, flipY = false
): BakedCurve {
    const anchorCount = anchors.length;
    if (anchorCount === 0)
        return EMPTY_CURVE;

    const scratch = getCurveScratch();
    const path = scratch.path;
    const seg = scratch.segment;
    resetPointBuffer(path);

    // Stage 1: pack anchors into a contiguous float32 XY buffer, applying HR vertical flip if requested.
    const anchorXY = new Float32Array(anchorCount * 2);
    for (let i = 0; i < anchorCount; i++) {
        anchorXY[i * 2] = anchors[i].x;
        anchorXY[i * 2 + 1] = flipY ? Math.fround(-anchors[i].y) : anchors[i].y;
    }

    let optimisedLength = 0;
    let start = 0;

    // Stage 2: partition anchors at red-anchor curve transitions and approximate each segment.
    for (let i = 0; i < anchorCount; i++) {
        if (anchors[i].curve === undefined && i < anchorCount - 1)
            continue;

        const segCount = i - start + 1;
        const segOffset = start * 2;
        const segType = anchors[start].curve ?? CurveType.Linear;
        const segDegree = anchors[start].degree;

        if (segCount === 1)
            pushPoint(path, anchorXY[segOffset], anchorXY[segOffset + 1]);
        else if (segCount > 1) {
            resetPointBuffer(seg);

            switch (segType) {
                case CurveType.Linear:
                    approximateLinear(anchorXY, segOffset, segCount, seg);
                    break;

                case CurveType.PerfectCurve: {
                    // Perfect arcs require exactly 3 anchors; fall back to B-spline if collinear or too dense.
                    const ok = segCount === 3 &&
                        approximateArc(
                            anchorXY[segOffset],
                            anchorXY[segOffset + 1],
                            anchorXY[segOffset + 2],
                            anchorXY[segOffset + 3],
                            anchorXY[segOffset + 4],
                            anchorXY[segOffset + 5],
                            seg,
                            1000
                        );
                    if (!ok) {
                        resetPointBuffer(seg);
                        approximateBSpline(
                            anchorXY,
                            segOffset,
                            segCount,
                            segDegree ?? segCount,
                            seg,
                            scratch
                        );
                    }
                    break;
                }

                case CurveType.Catmull: {
                    approximateCatmull(anchorXY, segOffset, segCount, seg);
                    if (optimiseCatmull)
                        optimisedLength += compactCatmullInPlace(seg);

                    break;
                }

                default:
                    approximateBSpline(
                        anchorXY,
                        segOffset,
                        segCount,
                        segDegree ?? segCount,
                        seg,
                        scratch
                    );
                    break;
            }

            appendSegment(path, seg);
        }

        start = i;
    }

    // Stage 3: build cumulative arc-length table and fit the curve tail to expectedDistance.
    return finalizeLength(path, optimisedLength, expectedDistance);
}

/**
 * Samples the position along a single span of `curve` at normalized `progress` (`0..1`),
 * writing float32-interpolated coordinates into `out`.
 *
 * @param curve - Baked curve to sample.
 * @param progress - Normalized arc-length fraction (clamped to `[0, 1]`).
 * @param out - Output coordinate object populated in place.
 */
export function sampleCurve(curve: BakedCurve, progress: number, out: Point2D): void {
    const count = curve.pointCount;
    if (count === 0) {
        out.x = 0;
        out.y = 0;
        return;
    }

    // Locate the first cumulative-length entry >= target distance `d` via binary search.
    const d = clamp(progress, 0, 1) * curve.distance;
    const i = lowerBound(curve.cumulativeLen, d, count);

    if (i <= 0) {
        out.x = curve.xy[0];
        out.y = curve.xy[1];
        return;
    }

    if (i >= count) {
        const last = (count - 1) * 2;

        out.x = curve.xy[last];
        out.y = curve.xy[last + 1];
        return;
    }

    const d0 = curve.cumulativeLen[i - 1];
    const d1 = curve.cumulativeLen[i];
    const i0 = (i - 1) * 2;

    if (approxEqual(d0, d1)) {
        out.x = curve.xy[i0];
        out.y = curve.xy[i0 + 1];
        return;
    }

    const i1 = i * 2;
    const p0x = curve.xy[i0];
    const p0y = curve.xy[i0 + 1];
    const p1x = curve.xy[i1];
    const p1y = curve.xy[i1 + 1];

    // Match osu! C# `Vector2.Lerp` float32 weight and interpolation rounding.
    const w = Math.fround((d - d0) / (d1 - d0));

    out.x = Math.fround(p0x + Math.fround(Math.fround(p1x - p0x) * w));
    out.y = Math.fround(p0y + Math.fround(Math.fround(p1y - p0y) * w));
}

/**
 * Samples a multi-span slider (`repeats + 1` spans) at overall `progress` (`0..1`),
 * folding odd spans backward along the path and writing the result into `out`.
 *
 * @param curve - Baked single-span curve.
 * @param repeats - Number of slider repeats (`spanCount - 1`).
 * @param progress - Overall slider progress across all spans (`0..1`).
 * @param out - Output coordinate object populated in place.
 */
export function sampleRepeatingCurve(
    curve: BakedCurve, repeats: number, progress: number, out: Point2D
): void {
    const spans = repeats + 1;
    let p = (progress * spans) % 1;
    const completed = Math.floor(progress * spans);

    if (completed % 2 === 1)
        p = 1 - p;
    // Pin progress >= 1 to the exact terminal end (1 for odd spans, 0 for even spans).
    if (progress >= 1)
        p = spans % 2 === 1 ? 1 : 0;

    sampleCurve(curve, p, out);
}

/**
 * Appends approximated segment vertices into `dst`, skipping the leading vertex if it
 * duplicates `dst`'s last vertex so adjacent segments join seamlessly.
 */
function appendSegment(dst: PointBuffer, seg: PointBuffer): void {
    if (seg.count === 0)
        return;

    let startIndex = 0;
    if (dst.count > 0) {
        const lastOff = (dst.count - 1) * 2;

        if (dst.data[lastOff] === seg.data[0] && dst.data[lastOff + 1] === seg.data[1])
            startIndex = 1;
    }

    for (let j = startIndex; j < seg.count; j++)
        pushPoint(dst, seg.data[j * 2], seg.data[j * 2 + 1]);
}

/**
 * Applies osu!'s legacy Catmull-Rom vertex compaction in place, dropping points closer than
 * 6 osu!px to the last retained vertex (except every 100th vertex and the segment end).
 *
 * @returns Total arc length lost to chord shortcuts (`optimisedLength`), added back as the
 * initial length offset in {@link finalizeLength} to match osu! C# `SliderPath`.
 */
function compactCatmullInPlace(seg: PointBuffer): number {
    const n = seg.count;
    const data = seg.data;

    let writeCount = 0;
    let hasLastStart = false;
    let startX = 0;
    let startY = 0;
    let lengthRemoved = 0;
    let optimisedLength = 0;

    for (let i = 0; i < n; i++) {
        const x = data[i * 2];
        const y = data[i * 2 + 1];

        if (!hasLastStart) {
            data[writeCount * 2] = x;
            data[writeCount * 2 + 1] = y;
            writeCount++;
            startX = x;
            startY = y;
            hasLastStart = true;
            continue;
        }

        const prevX = data[(i - 1) * 2];
        const prevY = data[(i - 1) * 2 + 1];
        const distFromStart = distance(startX, startY, x, y);
        lengthRemoved += distance(prevX, prevY, x, y);

        // Keep vertex once chord distance > 6 osu!px, at every 100-vertex span boundary, or at the tail.
        if (distFromStart > 6 || (i + 1) % 100 === 0 || i === n - 1) {
            data[writeCount * 2] = x;
            data[writeCount * 2 + 1] = y;
            writeCount++;
            optimisedLength += lengthRemoved - distFromStart;
            hasLastStart = false;
            lengthRemoved = 0;
        }
    }

    seg.count = writeCount;
    return optimisedLength;
}

/**
 * Builds the cumulative float64 arc-length table for `path` (seeded with `optimisedLength`
 * for Catmull compaction parity) and trims or extends the final vertex to `expectedDistance`.
 */
function finalizeLength(path: PointBuffer, optimisedLength: number, expectedDistance: number | undefined): BakedCurve {
    const pointCount = path.count;
    if (pointCount === 0)
        return EMPTY_CURVE;

    // Accumulate Euclidean segment lengths from float32 deltas (matching C# `Vector2.Length`).
    const source = path.data;
    const cumulativeLen = new Float64Array(pointCount + 1);
    let totalLen = optimisedLength;
    let lenCount = 1;
    cumulativeLen[0] = 0;

    for (let i = 0; i < pointCount - 1; i++) {
        const dx = Math.fround(source[(i + 1) * 2] - source[i * 2]);
        const dy = Math.fround(source[(i + 1) * 2 + 1] - source[i * 2 + 1]);

        totalLen += length(dx, dy);
        cumulativeLen[lenCount++] = totalLen;
    }

    if (expectedDistance !== undefined && totalLen !== expectedDistance) {
        // Degenerate tail guard: duplicate terminal vertices cannot be extrapolated past totalLen.
        const lastOff = (pointCount - 1) * 2;
        if (
            pointCount >= 2 &&
            source[lastOff] === source[lastOff - 2] &&
            source[lastOff + 1] === source[lastOff - 1] &&
            expectedDistance > totalLen
        ) {
            const xy = source.slice(0, pointCount * 2);

            const finalCumulative = new Float64Array(lenCount + 1);
            finalCumulative.set(cumulativeLen.subarray(0, lenCount));
            finalCumulative[lenCount] = totalLen;

            return {xy, cumulativeLen: finalCumulative, pointCount, distance: totalLen};
        }

        // Backtrack past vertices at or beyond expectedDistance to find the active tail segment.
        lenCount--;
        let endIndex = pointCount - 1;
        if (totalLen > expectedDistance) {
            while (lenCount > 0 && cumulativeLen[lenCount - 1] >= expectedDistance) {
                lenCount--;
                endIndex--;
            }
        }

        if (endIndex <= 0) {
            const xy = source.slice(0, (endIndex + 1) * 2);

            const finalCumulative = new Float64Array(lenCount + 1);
            finalCumulative.set(cumulativeLen.subarray(0, lenCount));
            finalCumulative[lenCount] = 0;
            return {xy, cumulativeLen: finalCumulative, pointCount: endIndex + 1, distance: 0};
        }

        // Project the final vertex along the unit direction of the last segment to hit expectedDistance.
        const prevOff = (endIndex - 1) * 2;
        const curOff = endIndex * 2;
        const dx = Math.fround(source[curOff] - source[prevOff]);
        const dy = Math.fround(source[curOff + 1] - source[prevOff + 1]);

        const invLen = Math.fround(1 / length(dx, dy));
        const dirX = Math.fround(dx * invLen);
        const dirY = Math.fround(dy * invLen);

        const rem = Math.fround(expectedDistance - cumulativeLen[lenCount - 1]);
        const xy = source.slice(0, (endIndex + 1) * 2);
        xy[curOff] = Math.fround(xy[prevOff] + Math.fround(dirX * rem));
        xy[curOff + 1] = Math.fround(xy[prevOff + 1] + Math.fround(dirY * rem));

        const finalCumulative = new Float64Array(lenCount + 1);
        finalCumulative.set(cumulativeLen.subarray(0, lenCount));
        finalCumulative[lenCount] = expectedDistance;

        return {xy, cumulativeLen: finalCumulative, pointCount: endIndex + 1, distance: expectedDistance};
    }

    const xy = source.slice(0, pointCount * 2);
    const finalCumulative = cumulativeLen.slice(0, lenCount);

    return {
        xy,
        cumulativeLen: finalCumulative,
        pointCount,
        distance: lenCount === 0 ? 0 : finalCumulative[lenCount - 1]
    };
}