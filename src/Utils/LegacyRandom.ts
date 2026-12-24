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

import {toInt, toUInt} from "./ConvertNumber";

/**
 * Xorshift128 pseudo-random number generator matching osu!stable's legacy RNG implementation.
 */
export class LegacyRandom {
    private readonly int_to_real = 1 / (2147483647 + 1);
    private readonly int_mask = toUInt(0x7FFFFFFF);
    private bitBuffer: number = 0;
    private bitIndex: number = 32;

    /** First 32-bit unsigned Xorshift state word, initialized from the constructor seed. */
    public x: number;
    /** Second 32-bit unsigned Xorshift state word. */
    public y = toUInt(842502087);
    /** Third 32-bit unsigned Xorshift state word. */
    public z = toUInt(3579807591);
    /** Fourth 32-bit unsigned Xorshift state word and most recently produced raw output. */
    public w = toUInt(273326509);

    /**
     * Creates a new Xorshift128 generator seeded with `seed` coerced to an unsigned 32-bit integer.
     *
     * @param seed - Initial 32-bit seed stored in {@link x}.
     */
    constructor(seed: number) {
        this.x = toUInt(seed);
    }

    /** Advances the Xorshift128 state and returns the next unsigned 32-bit integer. */
    public nextUInt(): number {
        const t = toUInt(this.x ^ (this.x << 11));

        [this.x, this.y, this.z] = [this.y, this.z, this.w];
        this.w = toUInt(this.w ^ (this.w >>> 19) ^ t ^ (t >>> 8));

        return this.w;
    }

    /** Generates a non-negative signed 32-bit integer in `[0, 2147483647]` by masking the sign bit of {@link nextUInt}. */
    public next(): number
    /**
     * Generates an integer in `[0, upperBound)`, truncating toward zero via `toInt`.
     *
     * @param upperBound - Exclusive upper bound.
     */
    public next(upperBound: number): number
    /**
     * Generates an integer in `[lowerBound, upperBound)`, truncating toward zero via `toInt`.
     *
     * @param lowerBound - Inclusive lower bound.
     * @param upperBound - Exclusive upper bound.
     */
    public next(lowerBound: number, upperBound: number): number
    public next(a?: number, upperBound?: number): number {
        if (a !== undefined && upperBound !== undefined)
            return toInt(a + this.nextNumber() * (upperBound - a));

        if (a !== undefined)
            return toInt(this.nextNumber() * a);

        return toInt(this.int_mask & this.nextUInt());
    }

    /** Generates a floating-point number in `[0, 1)` by scaling {@link next} by `1 / 2^31`. */
    public nextNumber(): number {
        return this.int_to_real * this.next();
    }

    /** Returns the next pseudo-random bit as a boolean, refilling an internal 32-bit buffer from {@link nextUInt} every 32 calls. */
    public nextBoolean(): boolean {
        if (this.bitIndex === 32) {
            this.bitBuffer = this.nextUInt();
            this.bitIndex = 1;

            return (this.bitBuffer & 1) === 1;
        }

        this.bitIndex++;
        this.bitBuffer >>>= 1;
        return (this.bitBuffer & 1) === 1;
    }
}