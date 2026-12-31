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

import {type PathLike, readFileSync, writeFileSync} from "node:fs";
import {readFile, writeFile} from "node:fs/promises";
import {Beatmap, type BeatmapInput, unwrapBeatmap} from "./api/beatmap";
import type {ParseDetail} from "./core/types";
import {encodeBeatmap} from "./format/encoder";

/**
 * Asynchronously reads a UTF-8 `.osu` file from disk and parses it into a {@link Beatmap}.
 *
 * @param path - Filesystem path to the `.osu` file.
 * @param detail - Parsing detail level (`"fast"` for difficulty/PP calculation, `"full"` to include metadata, editor, colours, and audio samples).
 * @returns A promise resolving to the parsed {@link Beatmap}.
 * @example
 * ```ts
 * const map = await readBeatmapFile("./map.osu", "fast");
 * ```
 */
export async function readBeatmapFile(path: PathLike, detail: ParseDetail): Promise<Beatmap> {
    const content = await readFile(path, "utf-8");
    return new Beatmap(content, detail);
}

/**
 * Synchronously reads a UTF-8 `.osu` file from disk and parses it into a {@link Beatmap}.
 *
 * @param path - Filesystem path to the `.osu` file.
 * @param detail - Parsing detail level (`"fast"` for difficulty/PP calculation, `"full"` to include metadata, editor, colours, and audio samples).
 * @returns The parsed {@link Beatmap}.
 * @example
 * ```ts
 * const map = readBeatmapFileSync("./map.osu", "full");
 * ```
 */
export function readBeatmapFileSync(path: PathLike, detail: ParseDetail): Beatmap {
    const content = readFileSync(path, "utf-8");
    return new Beatmap(content, detail);
}

/**
 * Asynchronously encodes a beatmap into `.osu` format (v128) and writes it as UTF-8 to disk.
 *
 * @param path - Destination filesystem path for the `.osu` file.
 * @param beatmap - {@link Beatmap} instance or raw `BeatmapData` to serialize.
 * @returns A promise that resolves once the file has been written.
 * @example
 * ```ts
 * await writeBeatmapFile("./out.osu", map);
 * ```
 */
export async function writeBeatmapFile(path: PathLike, beatmap: BeatmapInput): Promise<void> {
    await writeFile(path, encodeBeatmap(unwrapBeatmap(beatmap)), "utf-8");
}

/**
 * Synchronously encodes a beatmap into `.osu` format (v128) and writes it as UTF-8 to disk.
 *
 * @param path - Destination filesystem path for the `.osu` file.
 * @param beatmap - {@link Beatmap} instance or raw `BeatmapData` to serialize.
 * @example
 * ```ts
 * writeBeatmapFileSync("./out.osu", map);
 * ```
 */
export function writeBeatmapFileSync(path: PathLike, beatmap: BeatmapInput): void {
    writeFileSync(path, encodeBeatmap(unwrapBeatmap(beatmap)), "utf-8");
}