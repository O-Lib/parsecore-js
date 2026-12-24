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

import {readdirSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BEATMAPS_DIR = resolve(__dirname, "..", "beatmaps");
let cached: string[] | undefined;

interface ApproxOptions {
    rel?: number;
    abs?: number;
}

export function beatmapFiles(): string[] {
    cached ??= readdirSync(BEATMAPS_DIR)
        .filter(f => f.endsWith(".osu"))
        .sort()
        .map(f => join(BEATMAPS_DIR, f));

    return cached;
}

export function approximate(expected: number, options?: ApproxOptions) {
    const rel = options?.rel ?? (options?.abs !== undefined ? 0 : 1e-6);
    const abs = options?.abs ?? (options?.rel !== undefined ? 0 : 1e-12);
    const tolerance = Math.max(rel * Math.abs(expected), abs);
    const label = `approximate(${expected} ± ${tolerance})`;

    return {
        asymmetricMatch(receive: unknown): boolean {
            return typeof receive === "number" && Math.abs(receive - expected) <= tolerance;
        },
        toString: () => label,
        toAsymmetricMatcher: () => label
    };
}