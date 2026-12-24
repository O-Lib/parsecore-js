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

/** Represents a break period in a beatmap during which gameplay pauses. */
export class BreakPeriod {
    /** Minimum gap in milliseconds before a break begins after the preceding hit object. */
    public static readonly gap_before_break = 200;
    /** Minimum gap in milliseconds after a break ends before the next hit object. */
    public static readonly gap_after_break = 450;
    /** Minimum duration in milliseconds required for a break period to take effect in gameplay. */
    public static readonly min_break_duration = 650;
    /** Minimum total gap in milliseconds between hit objects needed to contain a break. */
    public static readonly min_gap_duration = 1300;

    /**
     * Creates a break period spanning the given start and end timestamps.
     *
     * @param startTime - Start timestamp of the break in milliseconds.
     * @param endTime - End timestamp of the break in milliseconds.
     */
    constructor(
        public readonly startTime: number,
        public readonly endTime: number,
    ) {
    }

    /** Total length of the break in milliseconds (`endTime - startTime`). */
    public get duration(): number {
        return this.endTime - this.startTime;
    }

    /** Whether this break lasts at least {@link min_break_duration} ms and takes effect in gameplay. */
    public get hasEffect(): boolean {
        return this.duration >= BreakPeriod.min_break_duration;
    }
}
