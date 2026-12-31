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

import {computeStrainDifficulty, snapshotStrainPeaks} from "../../core/accumulators/strain-series";
import {type ModInput, type ResolvedMods, resolveMods} from "../../core/mods";
import type {BeatmapData} from "../../core/types";
import {prepareManiaBeatmap} from "./prepare";
import {
    buildManiaStrainSeries,
    createManiaStrainState,
    MANIA_SECTION_LENGTH,
    type ManiaStrainState,
    stepManiaStrain
} from "./strain";
import type {ManiaDifficultyAttributes, ManiaStrains} from "./types";

// osu! C# ManiaDifficultyCalculator star rating scale factor.
const DIFFICULTY_MULTIPLIER = 0.018;

/**
 * Calculates osu!mania difficulty attributes (star rating, key count, object counts, and max combo)
 * for a native or converted beatmap.
 *
 * @param beatmap - Parsed beatmap data (native mania or osu!standard for conversion).
 * @param mods - Optional mod specification or pre-resolved mod state.
 * @returns Computed osu!mania difficulty attributes.
 * @example
 * ```ts
 * const attrs = calculateManiaDifficulty(beatmap, ["DT"]);
 * console.log(attrs.starRating, attrs.totalColumns);
 * ```
 */
export function calculateManiaDifficulty(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): ManiaDifficultyAttributes {
    const resolved = isResolvedMods(mods) ? mods : resolveMods(mods, "mania");
    const map = prepareManiaBeatmap(beatmap, resolved);

    if (map.count === 0)
        return createEmptyManiaAttributes(resolved, map.totalColumns, map.isConvert);

    const series = buildManiaStrainSeries(map, resolved.clockRate);
    const strain = createManiaStrainState(map.totalColumns);

    for (let i = 0; i < series.count; i++)
        stepManiaStrain(strain, series, i);

    return buildManiaDifficultyAttributes(
        resolved,
        map.totalColumns,
        map.isConvert,
        strain,
        map.maxCombo,
        map.noteCount,
        map.holdCount
    );
}

/**
 * Computes per-section peak strain values across an osu!mania beatmap for graphing or analysis.
 *
 * @param beatmap - Parsed beatmap data (native mania or osu!standard for conversion).
 * @param mods - Optional mod specification or pre-resolved mod state.
 * @returns Section length (400 ms) and peak strain series.
 * @example
 * ```ts
 * const strains = calculateManiaStrains(beatmap, ["HT"]);
 * ```
 */
export function calculateManiaStrains(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): ManiaStrains {
    const resolved = isResolvedMods(mods) ? mods : resolveMods(mods, "mania");
    const map = prepareManiaBeatmap(beatmap, resolved);

    if (map.count === 0) {
        return {
            mode: "mania",
            sectionLength: MANIA_SECTION_LENGTH,
            strain: new Float64Array(0)
        };
    }

    const series = buildManiaStrainSeries(map, resolved.clockRate);
    const strain = createManiaStrainState(map.totalColumns);

    for (let i = 0; i < series.count; i++)
        stepManiaStrain(strain, series, i);

    return {
        mode: "mania",
        sectionLength: MANIA_SECTION_LENGTH,
        strain: snapshotStrainPeaks(strain.series)
    };
}

/**
 * Assembles a {@link ManiaDifficultyAttributes} snapshot from the current strain accumulator state.
 * Shared by both full-map and gradual difficulty calculators.
 *
 * @param mods - Resolved mod configuration.
 * @param totalColumns - Total number of playable key columns.
 * @param isConvert - Whether the beatmap was converted from osu!standard.
 * @param strain - Accumulated mania strain state up to the current object.
 * @param maxCombo - Maximum combo accumulated so far.
 * @param noteCount - Tap note count accumulated so far.
 * @param holdCount - Hold note count accumulated so far.
 * @returns Difficulty attribute snapshot.
 */
export function buildManiaDifficultyAttributes(
    mods: ResolvedMods,
    totalColumns: number,
    isConvert: boolean,
    strain: ManiaStrainState,
    maxCombo: number,
    noteCount: number,
    holdCount: number
): ManiaDifficultyAttributes {
    const starRating = computeStrainDifficulty(strain.series) * DIFFICULTY_MULTIPLIER;

    return {
        mode: "mania",
        mods: mods.applied,
        clockRate: mods.clockRate,
        starRating,
        maxCombo,
        totalColumns,
        noteCount,
        holdCount,
        isConvert
    };
}

/**
 * Creates a zeroed {@link ManiaDifficultyAttributes} object for beatmaps with no hit objects.
 */
function createEmptyManiaAttributes(
    mods: ResolvedMods,
    totalColumns: number,
    isConvert: boolean
): ManiaDifficultyAttributes {
    return {
        mode: "mania",
        mods: mods.applied,
        clockRate: mods.clockRate,
        starRating: 0,
        maxCombo: 0,
        totalColumns,
        noteCount: 0,
        holdCount: 0,
        isConvert
    };
}

/**
 * Type guard that distinguishes an already-resolved {@link ResolvedMods} object from raw {@link ModInput}.
 */
function isResolvedMods(input: ModInput | ResolvedMods | undefined): input is ResolvedMods {
    return typeof input === "object" && input !== null && !Array.isArray(input) && "bits" in input;
}