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

// Scale factor 1 / 2^31 matching SharpNeat FastRandom / osu! LegacyRandom.INT_TO_REAL.
const INV_INT31 = 1 / (0x7fffffff + 1);
const INT31_MASK = 0x7fffffff;

/**
 * Mutable state for osu!'s `LegacyRandom` (Marsaglia Xorshift128 PRNG), used
 * for deterministic beatmap conversion in osu!catch (droplet jitter/HR offsets)
 * and osu!mania (osu!-to-mania pattern generation).
 */
export interface XorshiftState {
    x: number;
    y: number;
    z: number;
    w: number;
    bitBuffer: number;
    bitIndex: number;
}

/**
 * Initializes a new {@link XorshiftState} from a 32-bit integer seed, matching
 * osu!'s `LegacyRandom(int seed)` constructor.
 *
 * @param seed - Initial 32-bit seed value.
 * @returns Fresh PRNG state ready for sampling.
 */
export function createXorshift(seed: number): XorshiftState {
    return {
        x: seed >>> 0,
        // Fixed Marsaglia/FastRandom initial state constants required for osu! parity.
        y: 842502087,
        z: 3579807591,
        w: 273326509,
        bitBuffer: 0,
        // Start exhausted (32) so the first nextBit() call refills bitBuffer.
        bitIndex: 32
    };
}

/**
 * Generates a non-negative 31-bit integer in `[0, 0x7fffffff]`.
 *
 * @param s - Mutable PRNG state.
 * @returns Next 31-bit signed integer.
 */
export function nextInt31(s: XorshiftState): number {
    return (INT31_MASK & nextUint32(s)) | 0;
}

/**
 * Generates a uniform double in `[0, 1)` matching `LegacyRandom.NextDouble()`.
 *
 * @param s - Mutable PRNG state.
 * @returns Next pseudo-random float in `[0, 1)`.
 */
export function nextFloat(s: XorshiftState): number {
    return INV_INT31 * nextInt31(s);
}

/**
 * Generates an integer in `[lowerBound, upperBound)` matching `LegacyRandom.Next(min, max)`.
 *
 * @param s - Mutable PRNG state.
 * @param lowerBound - Inclusive lower bound.
 * @param upperBound - Exclusive upper bound.
 * @returns Next integer in `[lowerBound, upperBound)`.
 */
export function nextIntRange(s: XorshiftState, lowerBound: number, upperBound: number): number {
    return (lowerBound + nextFloat(s) * (upperBound - lowerBound)) | 0;
}

/**
 * Generates a single pseudo-random boolean matching `LegacyRandom.NextBool()`.
 *
 * Bits are consumed LSB-first from a 32-bit cache (`bitBuffer`), refilling from
 * {@link nextUint32} every 32 calls.
 *
 * @param s - Mutable PRNG state.
 * @returns Next pseudo-random boolean.
 */
export function nextBit(s: XorshiftState): boolean {
    if (s.bitIndex === 32) {
        s.bitBuffer = nextUint32(s);
        s.bitIndex = 1;
        return (s.bitBuffer & 1) === 1;
    }

    s.bitIndex++;
    s.bitBuffer >>>= 1;
    return (s.bitBuffer & 1) === 1;
}

/**
 * Advances the Xorshift128 generator by one step and returns the next unsigned
 * 32-bit word (`>>> 0` preserves C# `uint` overflow semantics).
 */
function nextUint32(s: XorshiftState): number {
    const t = s.x ^ (s.x << 11) >>> 0;
    [s.x, s.y, s.z, s.w] = [
        s.y,
        s.z,
        s.w,
        (s.w ^ (s.w >>> 19) ^ t ^ (t >>> 8)) >>> 0
    ];

    return s.w;
}