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

// Fixed recursion threshold matching .NET Framework's legacy IntrospectiveSort
// (used by osu!stable / osu!lazer sorting rather than 2 * floor(log2(n))).
const DEPTH_LIMIT = 32

/**
 * Sorts `items` in place using .NET's legacy introsort algorithm.
 *
 * JavaScript's `Array.prototype.sort` is stable (TimSort), whereas .NET's
 * `Array.Sort` is unstable introsort. Replicating the exact unstable ordering
 * preserves osu! C# parity when objects share identical sort keys (e.g. equal
 * timestamps).
 *
 * @param items - Array to sort in place.
 * @param compare - Comparator returning `< 0` if `a < b`, `> 0` if `a > b`, or `0` if equal.
 */
export function introsort<T>(items: T[], compare: (a: T, b: T) => number): void {
    const len = items.length
    if (len <= 1)
        return

    depthLimitedQuickSort(items, 0, len - 1, compare, DEPTH_LIMIT)
}

/**
 * Depth-limited Hoare quicksort over `items[left..right]` that falls back to
 * {@link heapSort} once `depthLimit` reaches zero.
 */
function depthLimitedQuickSort<T>(
    items: T[],
    left: number,
    right: number,
    compare: (a: T, b: T) => number,
    depthLimit: number
): void {
    do {
        if (depthLimit === 0) {
            heapSort(items, left, right, compare)
            return
        }

        // Median-of-three pivot selection across left, mid, and right endpoints.
        let i = left
        let j = right
        const mid = i + ((j - i) >>> 1)

        swapIfGreater(items, compare, i, mid)
        swapIfGreater(items, compare, i, j)
        swapIfGreater(items, compare, mid, j)

        const pivot = items[mid]

        // Hoare-style two-pointer partition around the chosen pivot.
        do {
            while (compare(items[i], pivot) < 0) {
                i++
            }
            while (compare(pivot, items[j]) < 0) {
                j--
            }

            if (i > j)
                break
            if (i < j) {
                const tmp = items[i];
                [items[i], items[j]] = [items[j], tmp]
            }

            i++
            j--
        } while (i <= j)

        depthLimit--

        // Recurse on the smaller partition and loop on the larger to bound stack depth.
        if (j - left <= right - i) {
            if (left < j)
                depthLimitedQuickSort(items, left, j, compare, depthLimit)

            left = i
        } else {
            if (i < right)
                depthLimitedQuickSort(items, i, right, compare, depthLimit)

            right = j
        }
    } while (left < right)
}

/**
 * In-place binary max-heapsort over the inclusive slice `items[lo..hi]`.
 */
function heapSort<T>(items: T[], lo: number, hi: number, compare: (a: T, b: T) => number): void {
    const n = hi - lo + 1

    // Build max-heap using 1-based heap indices mapped onto items[lo..hi].
    for (let i = n >>> 1; i >= 1; i--)
        downHeap(items, i, n, lo, compare)

    // Repeatedly extract the max element to the end of the unsorted prefix.
    for (let i = n; i > 1; i--) {
        const target = lo + i - 1
        const tmp = items[lo]

        items[lo] = items[target]
        items[target] = tmp
        downHeap(items, 1, i - 1, lo, compare)
    }
}

/**
 * Restores the max-heap invariant by sifting down the 1-based node `i` within
 * a heap of size `n` anchored at `items[lo]`.
 */
function downHeap<T>(items: T[], i: number, n: number, lo: number, compare: (a: T, b: T) => number): void {
    const d = items[lo + i - 1]
    const half = n >>> 1

    while (i <= half) {
        let child = i << 1
        if (child < n && compare(items[lo + child - 1], items[lo + child]) < 0)
            child++

        if (!(compare(d, items[lo + child - 1]) < 0))
            break

        items[lo + i - 1] = items[lo + child - 1]
        i = child
    }

    items[lo + i - 1] = d
}

/**
 * Swaps `items[a]` and `items[b]` if `a !== b` and `items[a] > items[b]`.
 */
function swapIfGreater<T>(items: T[], compare: (a: T, b: T) => number, a: number, b: number): void {
    if (a !== b && compare(items[a], items[b]) > 0) {
        const tmp = items[a]
        items[a] = items[b]
        items[b] = tmp
    }
}