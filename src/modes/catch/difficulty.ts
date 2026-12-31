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
import {
    buildCatchMovementSeries,
    type CatchMovementState,
    createCatchMovementState,
    stepCatchMovement
} from "./movement";
import {prepareCatchStage} from "./prepare";
import {processCatchStage} from "./processor";
import type {CatchDifficultyAttributes, CatchStrains} from "./types";

// Global osu!catch star-rating calibration factor and strain section duration (ms).
const DIFFICULTY_MULTIPLIER = 4.59;
const MOVEMENT_SECTION_LENGTH = 750;

/**
 * Calculates full osu!catch difficulty attributes (star rating, max combo, effective AR,
 * and fruit/droplet counts) for a parsed beatmap.
 *
 * @param beatmap - Parsed beatmap data (native catch or osu!standard to convert).
 * @param mods - Optional mod specification or pre-resolved mods.
 * @returns Computed osu!catch difficulty attributes.
 * @example
 * ```ts
 * const attrs = calculateCatchDifficulty(beatmap, "HDHR");
 * console.log(attrs.starRating, attrs.maxCombo);
 * ```
 */
export function calculateCatchDifficulty(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): CatchDifficultyAttributes {
    const resolved = isResolvedMods(mods) ? mods : resolveMods(mods, "catch");
    const stage = prepareCatchStage(beatmap, resolved);

    if (stage.topCount === 0)
        return createEmptyCatchAttributes(resolved, stage.approachRate);

    const map = processCatchStage(stage, resolved);
    const series = buildCatchMovementSeries(map, resolved.clockRate);
    const movement = createCatchMovementState();

    for (let i = 0; i < series.count; i++)
        stepCatchMovement(movement, series, i);

    return buildCatchDifficultyAttributes(
        resolved,
        stage.approachRate,
        movement,
        map.maxCombo,
        map.fruitCount,
        map.dropletCount,
        map.tinyDropletCount
    );
}

/**
 * Computes the per-section movement strain timeline (`750` ms bins) for an osu!catch beatmap.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Optional mod specification or pre-resolved mods.
 * @returns Movement strain peak array and section length metadata.
 */
export function calculateCatchStrains(
    beatmap: BeatmapData,
    mods?: ModInput | ResolvedMods
): CatchStrains {
    const resolved = isResolvedMods(mods) ? mods : resolveMods(mods, "catch");
    const stage = prepareCatchStage(beatmap, resolved);

    if (stage.topCount === 0) {
        return {
            mode: "catch",
            sectionLength: MOVEMENT_SECTION_LENGTH,
            movement: new Float64Array(0)
        };
    }

    const map = processCatchStage(stage, resolved);
    const series = buildCatchMovementSeries(map, resolved.clockRate);
    const movement = createCatchMovementState();

    for (let i = 0; i < series.count; i++)
        stepCatchMovement(movement, series, i);

    return {
        mode: "catch",
        sectionLength: MOVEMENT_SECTION_LENGTH,
        movement: snapshotStrainPeaks(movement.series)
    };
}

/**
 * Converts an accumulated movement strain state and object counts into a
 * {@link CatchDifficultyAttributes} snapshot (`starRating = sqrt(strainDifficulty) * 4.59`).
 */
export function buildCatchDifficultyAttributes(
    mods: ResolvedMods,
    approachRate: number,
    movement: CatchMovementState,
    maxCombo: number,
    fruitCount: number,
    dropletCount: number,
    tinyDropletCount: number
): CatchDifficultyAttributes {
    const starRating = Math.sqrt(computeStrainDifficulty(movement.series)) * DIFFICULTY_MULTIPLIER;

    return {
        mode: "catch",
        mods: mods.applied,
        clockRate: mods.clockRate,
        starRating,
        maxCombo,
        approachRate,
        fruitCount,
        dropletCount,
        tinyDropletCount
    };
}

/**
 * Returns zeroed {@link CatchDifficultyAttributes} for beatmaps containing no hit objects.
 */
function createEmptyCatchAttributes(
    mods: ResolvedMods,
    approachRate: number
): CatchDifficultyAttributes {
    return {
        mode: "catch",
        mods: mods.applied,
        clockRate: mods.clockRate,
        starRating: 0,
        maxCombo: 0,
        approachRate,
        fruitCount: 0,
        dropletCount: 0,
        tinyDropletCount: 0
    };
}

/**
 * Type guard that checks whether `input` is already a pre-resolved {@link ResolvedMods} object.
 */
function isResolvedMods(input: ModInput | ResolvedMods | undefined): input is ResolvedMods {
    return typeof input === "object" && input !== null && !Array.isArray(input) && "bits" in input;
}