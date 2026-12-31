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

/**
 * Growable buffer of interleaved 2D float32 coordinates (`[x0, y0, x1, y1, ...]`).
 */
export interface PointBuffer {
    /** Interleaved XY coordinate storage (`length >= count * 2`). */
    data: Float32Array;
    /** Number of active 2D points currently stored in {@link data}. */
    count: number;
}

/**
 * Reusable typed-array workspace shared across synchronous curve bakes to avoid
 * per-slider heap allocations.
 */
export interface CurveScratch {
    /** Accumulated polyline vertices across all segments of the curve being baked. */
    readonly path: PointBuffer;
    /** Temporary vertices for the current anchor segment before deduplicated append. */
    readonly segment: PointBuffer;
    /** Right-half working buffer for de Casteljau Bézier subdivision. */
    sub1: Float32Array;
    /** Left-half and combined working buffer for de Casteljau subdivision and flat emission. */
    sub2: Float32Array;
    /** Explicit LIFO stack storing packed `(degree + 1)`-point Bézier control polygons. */
    stack: Float32Array;
    /** In-place working copy of control points during B-spline decomposition. */
    work: Float32Array;
}

/**
 * Resets a {@link PointBuffer} to empty without reallocating its backing storage.
 *
 * @param buf - Buffer to reset.
 */
export function resetPointBuffer(buf: PointBuffer): void {
    buf.count = 0;
}

/**
 * Ensures `buf.data` can hold at least `minPoints` 2D vertices (`minPoints * 2` floats),
 * growing geometrically and preserving only the active prefix.
 *
 * @param buf - Target point buffer.
 * @param minPoints - Minimum required point capacity (not float count).
 */
export function ensurePointCapacity(buf: PointBuffer, minPoints: number): void {
    const needed = minPoints * 2;
    if (buf.data.length >= needed)
        return;

    // Double capacity from the current size (or 64 floats if empty) to amortize growth.
    let nextLen = buf.data.length || 64;
    while (nextLen < needed) {
        nextLen <<= 1;
    }

    const grown = new Float32Array(nextLen);
    grown.set(buf.data.subarray(0, buf.count * 2));

    buf.data = grown;
}

/**
 * Appends a single `(x, y)` vertex to a {@link PointBuffer}, growing storage if needed.
 *
 * @param buf - Target point buffer.
 * @param x - X coordinate (stored as float32).
 * @param y - Y coordinate (stored as float32).
 */
export function pushPoint(buf: PointBuffer, x: number, y: number): void {
    const index = buf.count * 2;
    if (index + 2 > buf.data.length)
        ensurePointCapacity(buf, buf.count + 1);

    buf.data[index] = x;
    buf.data[index + 1] = y;
    buf.count++;
}

/**
 * Returns `buf` unchanged if it already has at least `minLength` elements, or returns
 * a geometrically grown copy containing all existing values.
 *
 * @param buf - Existing float32 array.
 * @param minLength - Minimum required float32 element count.
 * @returns Either `buf` itself or the newly allocated grown array.
 */
export function ensureF32(buf: Float32Array, minLength: number): Float32Array {
    if (buf.length >= minLength)
        return buf;

    let nextLen = buf.length || 64;
    while (nextLen < minLength) {
        nextLen <<= 1;
    }

    const grown = new Float32Array(nextLen);
    grown.set(buf);

    return grown;
}

/** Module-scoped singleton workspace reused across synchronous curve bakes. */
let sharedScratch: CurveScratch | undefined;

/**
 * Returns the lazily initialized shared {@link CurveScratch} workspace for zero-allocation
 * reuse across curve bakes. Callers must not hold references across re-entrant bakes.
 *
 * @returns The shared curve scratch pool.
 */
export function getCurveScratch(): CurveScratch {
    sharedScratch ??= {
        path: createPointBuffer(512),
        segment: createPointBuffer(256),
        sub1: new Float32Array(128),
        sub2: new Float32Array(256),
        stack: new Float32Array(2048),
        work: new Float32Array(128)
    };

    return sharedScratch;
}

/**
 * Allocates a fresh {@link PointBuffer} pre-sized for `initialPoints` XY pairs.
 */
function createPointBuffer(initialPoints = 256): PointBuffer {
    return {
        data: new Float32Array(initialPoints * 2),
        count: 0
    };
}