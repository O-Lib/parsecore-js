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

/** Lightweight string buffer for building multi-line text output (such as `.osu` beatmap files) with a configurable line ending. */
export class TextWriter {
    private readonly _lines: string[] = [];
    private readonly _newLine: string;

    /**
     * Creates a new text writer.
     *
     * @param newLine - Line terminator appended by {@link writeLine} (defaults to `"\n"`).
     */
    constructor(newLine = "\n") {
        this._newLine = newLine;
    }

    /** Appends `value` without a trailing line break and returns `this` for chaining. */
    public write(value: string | number): this {
        this._lines.push(String(value));
        return this;
    }

    /** Appends `value` followed by the configured line terminator and returns `this` for chaining. */
    public writeLine(value: string | number = ""): this {
        this._lines.push(String(value), this._newLine);
        return this;
    }

    /** Joins and returns all buffered text written so far. */
    public toString(): string {
        return this._lines.join("");
    }
}