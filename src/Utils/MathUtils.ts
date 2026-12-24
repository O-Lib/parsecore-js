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

/**
 * Unstable introspective sort matching .NET's legacy `Array.Sort` behavior (median-of-three quicksort
 * falling back to heapsort after 32 recursion levels), preserving legacy tie-breaking order for equal elements.
 */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class LegacySortHelper {
    private static readonly quick_sort_depth_threshold = 32;

    /**
     * Sorts `keys` in place using `comparer` with .NET-compatible unstable partitioning.
     *
     * @param keys - Array to sort in place.
     * @param comparer - Comparison function returning `< 0`, `0`, or `> 0`.
     */
    public static sort<T>(keys: T[], comparer: (a: T, b: T) => number): void {
        if (!keys || keys.length === 0)
            return;

        LegacySortHelper.depthLimitedQuickSort(
            keys, 0, keys.length - 1, comparer, LegacySortHelper.quick_sort_depth_threshold
        );
    }

    /** Recursively partitions `[left, right]` around a median-of-three pivot, switching to {@link heapSort} when `depthLimit` reaches `0`. */
    private static depthLimitedQuickSort<T>(
        keys: T[], left: number, right: number, comparer: (a: T, b: T) => number, depthLimit: number
    ): void {
        do {
            if (depthLimit === 0) {
                LegacySortHelper.heapSort(keys, left, right, comparer);
                return;
            }

            let i = left;
            let j = right;

            const middle = i + ((j - i) >>> 1);
            LegacySortHelper.swapIfGreater(keys, comparer, i, middle);
            LegacySortHelper.swapIfGreater(keys, comparer, i, j);
            LegacySortHelper.swapIfGreater(keys, comparer, middle, j);

            const x = keys[middle];

            do {
                while (comparer(keys[i], x) < 0) {
                    i++;
                }

                while (comparer(x, keys[j]) < 0) {
                    j--;
                }

                if (i > j)
                    break;

                if (i < j)
                    [keys[i], keys[j]] = [keys[j], keys[i]];

                i++;
                j--;
            } while (i <= j);

            depthLimit--;

            if (j - left <= right - i) {
                if (left < j)
                    LegacySortHelper.depthLimitedQuickSort(keys, left, j, comparer, depthLimit);

                left = i;
            } else {
                if (i < right)
                    LegacySortHelper.depthLimitedQuickSort(keys, i, right, comparer, depthLimit);

                right = j;
            }
        } while (left < right);
    }

    /** Sorts the subarray `[lo, hi]` in place via max-heap selection when quicksort exceeds its recursion depth limit. */
    private static heapSort<T>(keys: T[], lo: number, hi: number, comparer: (a: T, b: T) => number): void {
        const n = hi - lo + 1;

        for (let i = Math.floor(n / 2); i >= 1; i--)
            LegacySortHelper.downHeap(keys, i, n, lo, comparer);

        for (let i = n; i > 1; i--) {
            LegacySortHelper.swap(keys, lo, lo + i - 1);
            LegacySortHelper.downHeap(keys, 1, i - 1, lo, comparer);
        }
    }

    /** Sifts the element at 1-based heap position `i` down through a max-heap of size `n` anchored at `lo`. */
    private static downHeap<T>(keys: T[], i: number, n: number, lo: number, comparer: (a: T, b: T) => number): void {
        const d = keys[lo + i - 1];

        while (i <= n / 2) {
            let child = 2 * i;

            if (child < n && comparer(keys[lo + child - 1], keys[lo + child]) < 0)
                child++;

            if (!(comparer(d, keys[lo + child - 1]) < 0))
                break;

            keys[lo + i - 1] = keys[lo + child - 1];
            i = child;
        }

        keys[lo + i - 1] = d;
    }

    private static swap<T>(keys: T[], i: number, j: number): void {
        if (i !== j)
            [keys[i], keys[j]] = [keys[j], keys[i]];
    }

    private static swapIfGreater<T>(keys: T[], comparer: (a: T, b: T) => number, a: number, b: number): void {
        if (a !== b) {
            if (comparer(keys[a], keys[b]) > 0)
                [keys[a], keys[b]] = [keys[b], keys[a]];
        }
    }
}

/** Restricts `value` to the inclusive range `[min, max]`. */
export function clamp(value: number, min: number, max: number): number {
    if (value < min)
        return min;

    if (value > max)
        return max;

    return value;
}

/**
 * Rounds `x` to the nearest integer using round-half-to-even (banker's rounding),
 * matching .NET's default `Math.Round` midpoint behavior.
 */
export function roundHalfEven(x: number): number {
    const floor = Math.floor(x);
    const diff = x - floor;

    if (diff !== 0.5)
        return Math.round(x);

    return floor % 2 === 0 ? floor : floor + 1;
}

/** Converts an angle from degrees to radians. */
export function degreesToRadians(degrees: number): number {
    return degrees * (Math.PI / 180);
}

/**
 * Linearly interpolates between `value1` and `value2` using `value1 * (1 - amount) + value2 * amount`.
 *
 * @param value1 - Starting value at `amount = 0`.
 * @param value2 - Ending value at `amount = 1`.
 * @param amount - Interpolation factor (not clamped).
 */
export function lerp(value1: number, value2: number, amount: number): number {
    return value1 * (1 - amount) + value2 * amount;
}

/**
 * Returns whether `value` is a finite, non-zero, non-subnormal IEEE 754 double (`|value| >= 2.2250738585072014e-308`),
 * matching .NET's `double.IsNormal`.
 */
export function isNormalNumber(value: number): boolean {
    return Number.isFinite(value) && Math.abs(value) >= 2.2250738585072014e-308;
}