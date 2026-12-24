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

import {toF32} from "./ConvertNumber";
import {almostEqualsF32} from "./Precision";
import {Vector2} from "./Vector2";

/**
 * Geometric properties of a circular arc fitted through three control points,
 * computed using single-precision (`float32`) arithmetic to match osu! slider path generation.
 */
export class CircularArcProperties {
    /** Starting angle of the arc in radians, measured from the positive x-axis around {@link centre}. */
    public readonly thetaStart: number;
    /** Non-negative angular span of the arc in radians. */
    public readonly thetaRange: number;
    /** Sweep direction of the arc: `1` for positive angle progression, `-1` for negative angle progression, or `0` when invalid. */
    public readonly direction: number;
    /** Radius of the fitted circle in osu!pixels (`float32`), or `0` when invalid. */
    public readonly radius: number;
    /** Center point of the fitted circle, or {@link Vector2.zero} when invalid. */
    public readonly centre: Vector2;
    /** Whether the provided control points formed a valid, non-degenerate circular arc. */
    public readonly isValid: boolean;

    /**
     * Creates circular arc properties directly from precomputed arc parameters.
     *
     * @param thetaStart - Starting angle in radians.
     * @param thetaRange - Angular span in radians.
     * @param direction - Sweep direction (`1` or `-1`).
     * @param radius - Circle radius.
     * @param centre - Circle center coordinates.
     */
    constructor(thetaStart: number, thetaRange: number, direction: number, radius: number, centre: Vector2);
    /**
     * Fits a circular arc passing through exactly three control points using `float32` arithmetic.
     * Sets {@link isValid} to `false` if the point count is not 3 or the points are collinear within `float32` precision.
     *
     * @param controlPoints - Ordered `[start, middle, end]` points along the arc.
     */
    constructor(controlPoints: Vector2[]);
    constructor(x: number | Vector2[], thetaRange?: number, direction?: number, radius?: number, centre?: Vector2) {
        if (typeof x === "number") {
            this.thetaStart = x;
            this.thetaRange = thetaRange as number;
            this.direction = direction as number;
            this.radius = radius as number;
            this.centre = centre as Vector2;
        } else {
            const controlPoints = x;

            if (controlPoints.length !== 3) {
                this.isValid = false;
                this.thetaStart = 0;
                this.thetaRange = 0;
                this.direction = 0;
                this.radius = 0;
                this.centre = Vector2.zero;
                return;
            }

            const a = controlPoints[0];
            const b = controlPoints[1];
            const c = controlPoints[2];

            if (
                almostEqualsF32(
                    0,
                    toF32(
                        toF32(toF32(b.y - a.y) * toF32(c.x - a.x))
                        - toF32(toF32(b.x - a.x) * toF32(c.y - a.y))
                    )
                )
            ) {
                this.isValid = false;
                this.thetaStart = 0;
                this.thetaRange = 0;
                this.direction = 0;
                this.radius = 0;
                this.centre = Vector2.zero;
                return;
            }

            const d = toF32(
                2 * toF32(
                    toF32(
                        toF32(a.x * b.subtract(c).y)
                        + toF32(b.x * c.subtract(a).y)
                    ) + toF32(c.x * a.subtract(b).y)
                )
            );

            const aSq = a.lengthSquared;
            const bSq = b.lengthSquared;
            const cSq = c.lengthSquared;

            this.centre = new Vector2(
                toF32(toF32(aSq * b.subtract(c).y) + toF32(bSq * c.subtract(a).y)) + toF32(cSq * a.subtract(b).y),
                toF32(toF32(aSq * c.subtract(b).x) + toF32(bSq * a.subtract(c).x)) + toF32(cSq * b.subtract(a).x)
            ).divide(d);

            const dA = a.subtract(this.centre);
            const dC = c.subtract(this.centre);

            this.radius = dA.length;
            this.thetaStart = Math.atan2(dA.y, dA.x);

            let thetaEnd = Math.atan2(dC.y, dC.x);

            while (thetaEnd < this.thetaStart) {
                thetaEnd += 2 * Math.PI;
            }

            this.direction = 1;
            this.thetaRange = thetaEnd - this.thetaStart;

            let orthoAtoC = c.subtract(a);
            orthoAtoC = new Vector2(orthoAtoC.y, -orthoAtoC.x);

            if (orthoAtoC.dot(b.subtract(a)) < 0) {
                this.direction = -this.direction;
                this.thetaRange = 2 * Math.PI - this.thetaRange;
            }
        }

        this.isValid = true;
    }

    /** Ending angle of the arc in radians, computed as `thetaStart + thetaRange * direction`. */
    public get thetaEnd(): number {
        return this.thetaStart + this.thetaRange * this.direction;
    }
}