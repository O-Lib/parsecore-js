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

/** Comparison function returning a negative number if `a < b`, zero if equal, or a positive number if `a > b`. */
export type Comparator<T> = (a: T, b: T) => number

/**
 * Searches a sorted array for `item` using `comparer`.
 *
 * @param list - Array sorted in ascending order according to `comparer`.
 * @param item - Element to locate.
 * @param comparer - Ordering function comparing an element from `list` against `item`.
 * @returns The matching element's index, or the bitwise complement (`~insertionIndex`) of where `item` would be inserted if not found.
 */
export function binarySearch<T>(list: readonly T[], item: T, comparer: (a: T, b: T) => number): number {
    let lo = 0;
    let hi = list.length - 1;

    while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        const cmp = comparer(list[mid] as T, item);

        if (cmp === 0)
            return mid;

        if (cmp < 0)
            lo = mid + 1;
        else
            hi = mid - 1;
    }

    return ~lo;
}

/**
 * Inserts `item` into a sorted array in place, placing it after any existing elements that compare equal.
 *
 * @param list - Sorted array to mutate.
 * @param item - Element to insert.
 * @param compare - Ordering function for elements in `list`.
 * @returns The index at which `item` was inserted.
 */
export function addInPlace<T>(list: T[], item: T, compare: Comparator<T>): number {
    let lo = 0;
    let hi = list.length;

    while (lo < hi) {
        const mid = (lo + hi) >>> 1;

        if (compare(list[mid], item) <= 0)
            lo = mid + 1;
        else
            hi = mid;
    }

    list.splice(lo, 0, item);
    return lo;
}

/**
 * Removes the first occurrence of `item` from `list` in place.
 *
 * @returns `true` if an element was removed; `false` if `item` was not found.
 */
export function remove<T>(list: T[], item: T): boolean {
    const index = list.indexOf(item);

    if (index === -1)
        return false;

    list.splice(index, 1);
    return true;
}

/** Sums all numbers in `list`, returning `0` for an empty array. */
export function sum(list: readonly number[]): number
/**
 * Sums numeric values projected from each element of `list`, returning `0` for an empty array.
 *
 * @param list - Source elements to aggregate.
 * @param selector - Extracts the numeric value contributed by each element.
 */
export function sum<T>(list: readonly T[], selector: (item: T) => number): number
export function sum<T>(list: readonly T[], selector?: (item: T) => number): number {
    return list.reduce(
        (acc, item) => acc + (selector ? selector(item) : (item as number)), 0
    );
}

/**
 * Returns the maximum value in `values` without spreading arguments onto the call stack,
 * or `-Infinity` if `values` is empty.
 */
export function maxOf(values: readonly number[]): number {
    let max = -Infinity

    for (const value of values) {
        if (value > max)
            max = value
    }

    return max
}