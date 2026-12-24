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

/**
 * Two-dimensional vector whose components and operations are narrowed to `float32` via {@link toF32}
 * to match osu!'s single-precision geometry calculations.
 */
export class Vector2 {
    /** Frozen `(0, 0)` origin vector. */
    public static readonly zero = Object.freeze(new Vector2(0, 0)) as Vector2;

    /** Horizontal component in `float32`. */
    public x: number;
    /** Vertical component in `float32`. */
    public y: number;

    /**
     * Creates a vector from explicit `x` and `y` coordinates, narrowing both to `float32`.
     *
     * @param x - Horizontal component.
     * @param y - Vertical component.
     */
    constructor(x: number, y: number);
    /**
     * Creates a vector with both components set to `value`, narrowed to `float32`.
     *
     * @param value - Value assigned to both {@link x} and {@link y}.
     */
    constructor(value: number);
    constructor(xOrValue: number, y?: number) {
        if (y === undefined) {
            this.x = toF32(xOrValue);
            this.y = toF32(xOrValue);
            return;
        }

        this.x = toF32(xOrValue);
        this.y = toF32(y);
    }

    /** Euclidean length (`sqrt(x^2 + y^2)`) evaluated in `float32`. */
    public get length(): number {
        return toF32(Math.sqrt(toF32(toF32(this.x * this.x) + toF32(this.y * this.y))));
    }

    /** Squared Euclidean length (`x^2 + y^2`) evaluated in `float32`. */
    public get lengthSquared(): number {
        return toF32(toF32(this.x * this.x) + toF32(this.y * this.y));
    }

    /** Scales this vector in place to unit length using `float32` arithmetic. */
    public normalize(): void {
        const num = toF32(1 / this.length);
        this.x = toF32(this.x * num);
        this.y = toF32(this.y * num);
    }

    /** Returns a unit-length copy of this vector without mutating the original. */
    public normalized(): Vector2 {
        const copy = new Vector2(this.x, this.y);
        copy.normalize();

        return copy;
    }

    /** Euclidean distance between this vector and `other`, evaluated in `float32`. */
    public distance(other: Vector2): number {
        return toF32(
            Math.sqrt(
                toF32(
                    toF32(toF32(other.x - this.x) * toF32(other.x - this.x))
                    + toF32(toF32(other.y - this.y) * toF32(other.y - this.y))
                )
            )
        );
    }

    /** Dot product (`this.x * other.x + this.y * other.y`) evaluated in `float32`. */
    public dot(other: Vector2): number {
        return toF32(toF32(this.x * other.x) + toF32(this.y * other.y));
    }

    /** Returns a new vector equal to the component-wise sum of this vector and `other`. */
    public add(other: Vector2): Vector2 {
        return new Vector2(this.x + other.x, this.y + other.y);
    }

    /** Returns a new vector equal to `this - other` component-wise. */
    public subtract(other: Vector2): Vector2 {
        return new Vector2(this.x - other.x, this.y - other.y);
    }

    /** Returns a new vector equal to the component-wise product of this vector and `other`. */
    public multiply(other: Vector2): Vector2;
    /** Returns a new vector with both components scaled by `float32(value)`. */
    public multiply(value: number): Vector2;
    public multiply(a: Vector2 | number): Vector2 {
        if (a instanceof Vector2)
            return new Vector2(this.x * a.x, this.y * a.y);

        const scale = toF32(a);
        return new Vector2(this.x * scale, this.y * scale);
    }

    /** Returns a new vector equal to the component-wise quotient `this / other`. */
    public divide(other: Vector2): Vector2;
    /** Returns a new vector with both components divided by `float32(value)`. */
    public divide(value: number): Vector2;
    public divide(a: Vector2 | number): Vector2 {
        if (a instanceof Vector2)
            return new Vector2(this.x / a.x, this.y / a.y);

        const scale = toF32(a);
        return new Vector2(this.x / scale, this.y / scale);
    }

    /** Checks exact component-wise equality (`x` and `y`) against `other`. */
    public equals(other: Vector2): boolean {
        return this.x === other.x && this.y === other.y;
    }
}