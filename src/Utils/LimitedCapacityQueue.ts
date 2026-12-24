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

/** Fixed-capacity numeric ring buffer that overwrites the oldest element once full. */
export class LimitedCapacityQueue {
    private readonly array: number[];
    private start: number = 0;
    private end: number = 0;

    /** Number of elements currently stored in the queue. */
    public length: number = 0;

    /**
     * Creates a bounded ring-buffer queue with the given maximum capacity.
     *
     * @param capacity - Maximum number of elements the queue can retain before overwriting the oldest entry.
     * @throws `RangeError` if `capacity` is negative.
     */
    constructor(
        private readonly capacity: number
    ) {
        if (capacity < 0)
            throw new RangeError("The capacity cannot be negative number.");

        this.array = new Array<number>(capacity);
        this.clear();
    }

    /** Whether the queue has reached its configured capacity. */
    public get full(): boolean {
        return this.length === this.capacity;
    }

    /**
     * Returns the element at logical position `index` from oldest (`0`) to newest (`length - 1`).
     * Passing `-1` returns the most recently enqueued element.
     *
     * @param index - Zero-based logical index, or `-1` for the last element.
     * @throws `RangeError` if `index` is out of bounds.
     */
    public getIndex(index: number): number {

        if (index === -1)
            index = this.length - 1;

        if (index < 0 || index >= this.length)
            throw new RangeError(`Out of range: ${index}`);

        return this.array[(this.start + index) % this.capacity];
    }

    /** Resets the queue to empty without reallocating its backing array. */
    public clear(): void {
        this.start = 0;
        this.end = -1;
        this.length = 0;
    }

    /**
     * Removes and returns the oldest element in the queue.
     *
     * @throws If the queue is empty.
     */
    public dequeue(): number {
        if (this.length === 0)
            throw new Error("The queue is empty.");

        const list = this.array[this.start];
        this.start = (this.start + 1) % this.capacity;
        this.length--;

        return list;
    }

    /**
     * Appends `item` to the back of the queue, overwriting the oldest element if already {@link full}.
     * Does nothing when the queue capacity is `0`.
     */
    public enqueue(item: number): void {
        if (this.capacity === 0)
            return

        this.end = (this.end + 1) % this.capacity;

        if (this.full)
            this.start = (this.start + 1) % this.capacity;
        else
            this.length++;

        this.array[this.end] = item;
    }
}