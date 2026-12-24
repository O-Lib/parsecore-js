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

import {inspect} from "node:util";
import type {Vector2} from "../../../Utils/Vector2";
import type {PathType} from "./PathType";

/** Single anchor point along a {@link SliderPath}, optionally starting a new spline segment with a specified {@link PathType}. */
export class PathControlPoint {
    /** Position of the control point relative to the slider's origin, in osu!pixels. */
    public position: Vector2;
    /** Curve interpolation type starting at this point, or `undefined` to continue the active segment. */
    public type?: PathType;

    /**
     * Creates a slider path control point.
     *
     * @param position - Position relative to the slider head, in osu!pixels.
     * @param type - Optional curve type beginning a new segment at this point.
     */
    constructor(position: Vector2, type?: PathType) {
        this.position = position;
        this.type = type;
    }

    [inspect.custom](): string {
        return this.type === undefined
            ? `PathControlPoint(Position: ${this.position})`
            : `PathControlPoint(Position: ${this.position}, Type: ${this.type})`;
    }
}