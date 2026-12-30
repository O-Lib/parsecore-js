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

import type {ModInput, ResolvedMods} from "../core/mods";
import type {GameMode} from "../core/types";
import {
    calculateDifficulty,
    calculateStrains,
    createGradualDifficulty,
    createGradualPerformance,
    type ModeDifficultyMap,
    type ModeGradualDifficultyMap,
    type ModeGradualPerformanceMap,
    type ModeStrainsMap
} from "../pipeline/dispatch";
import {type BeatmapInput, unwrapBeatmap} from "./beatmap";

/** Configuration options for {@link Difficulty} calculations. */
export interface DifficultyOptions<M extends GameMode = GameMode> {
    /** Mods to apply as acronyms, bitflags, mod specs, or pre-resolved mods. Defaults to NoMod. */
    readonly mods?: ModInput | ResolvedMods;
    /** Explicit target game mode override (e.g. for converts). Defaults to the beatmap's native mode. */
    readonly mode?: M;
}

let warnFullDetail = false;

/** Emits a one-time performance hint when a `"full"`-detail beatmap is passed into difficulty calculation. */
function warnIfFullDetail(beatmap: BeatmapInput): void {
    if (!warnFullDetail && beatmap.detail === "full") {
        warnFullDetail = true;
        console.warn("If you want to improve your speed performance, set the beatmap detail to 'fast'.");
    }
}

/**
 * Reusable difficulty, strain, and gradual calculation builder bound to optional mods and game mode.
 *
 * When `mode` is specified in the constructor options, return types narrow automatically to that mode's
 * specific attribute, strain, and gradual calculator types.
 *
 * @example
 * ```ts
 * const beatmap = new Beatmap(osuText, "fast");
 * const attrs = new Difficulty({mods: ["HD", "DT"]}).calculate(beatmap);
 * ```
 */
export class Difficulty<M extends GameMode = GameMode> {
    /** Configured mods applied to every calculation performed by this instance. */
    public readonly mods?: ModInput | ResolvedMods;
    /** Configured game mode override, or `undefined` to use each beatmap's native mode. */
    public readonly mode?: M;

    /**
     * Creates a new difficulty calculator with optional mod and mode overrides.
     *
     * @param options - Optional mod configuration and target game mode.
     */
    constructor(options?: DifficultyOptions<M>) {
        this.mods = options?.mods;
        this.mode = options?.mode;
    }

    /**
     * Calculates full-map difficulty attributes (star rating, skill ratings, object counts, etc.).
     *
     * @param beatmap - Parsed {@link Beatmap} or raw `BeatmapData`.
     * @returns Mode-specific difficulty attributes.
     */
    public calculate(beatmap: BeatmapInput): ModeDifficultyMap[M] {
        warnIfFullDetail(beatmap);

        return calculateDifficulty(unwrapBeatmap(beatmap), {
            mods: this.mods,
            mode: this.mode
        }) as ModeDifficultyMap[M];
    }

    /**
     * Calculates per-section strain curves across the beatmap for graphing or analysis.
     *
     * @param beatmap - Parsed {@link Beatmap} or raw `BeatmapData`.
     * @returns Mode-specific strain arrays and section length in milliseconds.
     */
    public strains(beatmap: BeatmapInput): ModeStrainsMap[M] {
        warnIfFullDetail(beatmap);

        return calculateStrains(unwrapBeatmap(beatmap), {
            mods: this.mods,
            mode: this.mode
        }) as ModeStrainsMap[M];
    }

    /**
     * Creates an incremental difficulty calculator that yields difficulty attributes object-by-object.
     *
     * @param beatmap - Parsed {@link Beatmap} or raw `BeatmapData`.
     * @returns Mode-specific gradual difficulty iterator/calculator.
     */
    public gradual(beatmap: BeatmapInput): ModeGradualDifficultyMap[M] {
        warnIfFullDetail(beatmap);

        return createGradualDifficulty(unwrapBeatmap(beatmap), {
            mods: this.mods,
            mode: this.mode
        }) as ModeGradualDifficultyMap[M];
    }

    /**
     * Creates an incremental performance calculator that updates PP object-by-object for live play or replays.
     *
     * @param beatmap - Parsed {@link Beatmap} or raw `BeatmapData`.
     * @returns Mode-specific gradual performance calculator.
     */
    public gradualPerformance(beatmap: BeatmapInput): ModeGradualPerformanceMap[M] {
        warnIfFullDetail(beatmap);

        return createGradualPerformance(unwrapBeatmap(beatmap), {
            mods: this.mods,
            mode: this.mode
        }) as ModeGradualPerformanceMap[M];
    }
}