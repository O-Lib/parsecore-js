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

import type {Vector2} from "../../Utils/Vector2";
import {type HasXPosition, isHasXPosition} from "./HasXPosition";
import {type HasYPosition, isHasYPosition} from "./HasYPosition";

/** Hit object positioned in 2D playfield coordinates. */
export interface HasPosition extends HasXPosition, HasYPosition {
    /** Playfield coordinates of this hit object, in osu!pixels. */
    position: Vector2;
}

/** Checks whether `obj` implements {@link HasPosition}. */
export function isHasPosition(obj: unknown): obj is HasPosition {
    return typeof obj === "object" && obj !== null
        && isHasXPosition(obj)
        && isHasYPosition(obj)
        && "position" in obj;
}