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
import type {BeatmapData, GameMode} from "../core/types";
import {calculateCatchDifficulty, calculateCatchStrains} from "../modes/catch/difficulty";
import {
    type CatchGradualDifficulty,
    type CatchGradualPerformance,
    createCatchGradualDifficulty,
    createCatchGradualPerformance
} from "../modes/catch/gradual";
import {calculateCatchPerformance} from "../modes/catch/performance";
import type {
    CatchDifficultyAttributes,
    CatchPerformanceAttributes,
    CatchScoreInput,
    CatchStrains
} from "../modes/catch/types";
import {calculateManiaDifficulty, calculateManiaStrains} from "../modes/mania/difficulty";
import {
    createManiaGradualDifficulty,
    createManiaGradualPerformance,
    type ManiaGradualDifficulty,
    type ManiaGradualPerformance
} from "../modes/mania/gradual";
import {calculateManiaPerformance} from "../modes/mania/performance";
import type {
    ManiaDifficultyAttributes,
    ManiaPerformanceAttributes,
    ManiaScoreInput,
    ManiaStrains
} from "../modes/mania/types";
import {calculateOsuDifficulty, calculateOsuStrains} from "../modes/osu/difficulty";
import {
    createOsuGradualDifficulty,
    createOsuGradualPerformance,
    type OsuGradualDifficulty,
    type OsuGradualPerformance
} from "../modes/osu/gradual";
import {calculateOsuPerformance} from "../modes/osu/performance";
import type {
    OsuDifficultyAttributes,
    OsuPerformanceAttributes,
    OsuScoreInput,
    OsuStrains
} from "../modes/osu/types";
import {calculateTaikoDifficulty, calculateTaikoStrains} from "../modes/taiko/difficulty";
import {
    createTaikoGradualDifficulty,
    createTaikoGradualPerformance,
    type TaikoGradualDifficulty,
    type TaikoGradualPerformance
} from "../modes/taiko/gradual";
import {calculateTaikoPerformance} from "../modes/taiko/performance";
import type {
    TaikoDifficultyAttributes,
    TaikoPerformanceAttributes,
    TaikoScoreInput,
    TaikoStrains
} from "../modes/taiko/types";

/** Mapping from each {@link GameMode} to its corresponding difficulty attributes type. */
export interface ModeDifficultyMap {
    readonly osu: OsuDifficultyAttributes;
    readonly taiko: TaikoDifficultyAttributes;
    readonly catch: CatchDifficultyAttributes;
    readonly mania: ManiaDifficultyAttributes;
}

/** Mapping from each {@link GameMode} to its corresponding performance attributes type. */
export interface ModePerformanceMap {
    readonly osu: OsuPerformanceAttributes;
    readonly taiko: TaikoPerformanceAttributes;
    readonly catch: CatchPerformanceAttributes;
    readonly mania: ManiaPerformanceAttributes;
}

/** Mapping from each {@link GameMode} to its corresponding score input type. */
export interface ModeScoreMap {
    readonly osu: OsuScoreInput;
    readonly taiko: TaikoScoreInput;
    readonly catch: CatchScoreInput;
    readonly mania: ManiaScoreInput;
}

/** Mapping from each {@link GameMode} to its corresponding strain breakdown type. */
export interface ModeStrainsMap {
    readonly osu: OsuStrains;
    readonly taiko: TaikoStrains;
    readonly catch: CatchStrains;
    readonly mania: ManiaStrains;
}

/** Mapping from each {@link GameMode} to its corresponding gradual difficulty calculator type. */
export interface ModeGradualDifficultyMap {
    readonly osu: OsuGradualDifficulty;
    readonly taiko: TaikoGradualDifficulty;
    readonly catch: CatchGradualDifficulty;
    readonly mania: ManiaGradualDifficulty;
}

/** Mapping from each {@link GameMode} to its corresponding gradual performance calculator type. */
export interface ModeGradualPerformanceMap {
    readonly osu: OsuGradualPerformance;
    readonly taiko: TaikoGradualPerformance;
    readonly catch: CatchGradualPerformance;
    readonly mania: ManiaGradualPerformance;
}

/** Discriminated union (keyed by `mode`) of difficulty attributes across all four osu! game modes. */
export type DifficultyAttributes = ModeDifficultyMap[GameMode];

/** Discriminated union (keyed by `mode`) of performance (PP) attributes across all four osu! game modes. */
export type PerformanceAttributes = ModePerformanceMap[GameMode];

/** Union of score input payloads accepted by performance calculators across all four osu! game modes. */
export type ScoreInput = ModeScoreMap[GameMode];

/** Discriminated union (keyed by `mode`) of per-section strain curves across all four osu! game modes. */
export type Strains = ModeStrainsMap[GameMode];

/** Union of incremental difficulty calculators across all four osu! game modes. */
export type GradualDifficulty = ModeGradualDifficultyMap[GameMode];

/** Union of incremental performance calculators across all four osu! game modes. */
export type GradualPerformance = ModeGradualPerformanceMap[GameMode];

/** Internal dispatch options accepted by pipeline calculation helpers. */
export interface CalculationOptions<M extends GameMode = GameMode> {
    readonly mods?: ModInput | ResolvedMods;
    readonly mode?: M;
}

/**
 * Dispatches full-map difficulty calculation to the target game mode implementation.
 *
 * @param beatmap - Parsed beatmap data.
 * @param options - Optional mod configuration and mode override (defaults to `beatmap.mode`).
 * @returns Mode-specific difficulty attributes.
 */
export function calculateDifficulty<M extends GameMode>(
    beatmap: BeatmapData,
    options: CalculationOptions<M> & { readonly mode: M }
): ModeDifficultyMap[M];
export function calculateDifficulty(
    beatmap: BeatmapData,
    options?: CalculationOptions
): DifficultyAttributes;
export function calculateDifficulty(
    beatmap: BeatmapData,
    options?: CalculationOptions
): DifficultyAttributes {
    const mode = options?.mode ?? beatmap.mode;
    const mods = options?.mods;

    switch (mode) {
        case "osu":
            return calculateOsuDifficulty(beatmap, mods);
        case "taiko":
            return calculateTaikoDifficulty(beatmap, mods);
        case "catch":
            return calculateCatchDifficulty(beatmap, mods);
        case "mania":
            return calculateManiaDifficulty(beatmap, mods);
        default:
            throw new RangeError(`Unsupported game mode: "${String(mode)}".`);
    }
}

/**
 * Dispatches performance (PP) calculation to the mode matching `attrs.mode`.
 *
 * @param attrs - Precomputed difficulty attributes for the beatmap and mod combination.
 * @param score - Optional mode-specific score statistics; defaults to a 100% full combo when omitted.
 * @returns Mode-specific performance attributes.
 */
export function calculatePerformance(
    attrs: OsuDifficultyAttributes,
    score?: OsuScoreInput
): OsuPerformanceAttributes;
export function calculatePerformance(
    attrs: TaikoDifficultyAttributes,
    score?: TaikoScoreInput
): TaikoPerformanceAttributes;
export function calculatePerformance(
    attrs: CatchDifficultyAttributes,
    score?: CatchScoreInput
): CatchPerformanceAttributes;
export function calculatePerformance(
    attrs: ManiaDifficultyAttributes,
    score?: ManiaScoreInput
): ManiaPerformanceAttributes;
export function calculatePerformance(
    attrs: DifficultyAttributes,
    score?: ScoreInput
): PerformanceAttributes;
export function calculatePerformance(
    attrs: DifficultyAttributes,
    score?: ScoreInput
): PerformanceAttributes {
    const mode = attrs.mode;
    switch (mode) {
        case "osu":
            return calculateOsuPerformance(attrs, score as OsuScoreInput | undefined);
        case "taiko":
            return calculateTaikoPerformance(attrs, score as TaikoScoreInput | undefined);
        case "catch":
            return calculateCatchPerformance(attrs, score as CatchScoreInput | undefined);
        case "mania":
            return calculateManiaPerformance(attrs, score as ManiaScoreInput | undefined);
        default:
            throw new RangeError(`Unsupported game mode: "${String(mode)}".`);
    }
}

/**
 * Dispatches per-section strain calculation to the target game mode implementation.
 *
 * @param beatmap - Parsed beatmap data.
 * @param options - Optional mod configuration and mode override (defaults to `beatmap.mode`).
 * @returns Mode-specific strain arrays and section length.
 */
export function calculateStrains<M extends GameMode>(
    beatmap: BeatmapData,
    options: CalculationOptions<M> & { readonly mode: M }
): ModeStrainsMap[M];
export function calculateStrains(
    beatmap: BeatmapData,
    options?: CalculationOptions
): Strains;
export function calculateStrains(
    beatmap: BeatmapData,
    options?: CalculationOptions
): Strains {
    const mode = options?.mode ?? beatmap.mode;
    const mods = options?.mods;

    switch (mode) {
        case "osu":
            return calculateOsuStrains(beatmap, mods);
        case "taiko":
            return calculateTaikoStrains(beatmap, mods);
        case "catch":
            return calculateCatchStrains(beatmap, mods);
        case "mania":
            return calculateManiaStrains(beatmap, mods);
        default:
            throw new RangeError(`Unsupported game mode: "${String(mode)}".`);
    }
}

/**
 * Creates a gradual difficulty calculator for the target game mode.
 *
 * @param beatmap - Parsed beatmap data.
 * @param options - Optional mod configuration and mode override (defaults to `beatmap.mode`).
 * @returns Mode-specific gradual difficulty calculator.
 */
export function createGradualDifficulty<M extends GameMode>(
    beatmap: BeatmapData,
    options: CalculationOptions<M> & { readonly mode: M }
): ModeGradualDifficultyMap[M];
export function createGradualDifficulty(
    beatmap: BeatmapData,
    options?: CalculationOptions
): GradualDifficulty;
export function createGradualDifficulty(
    beatmap: BeatmapData,
    options?: CalculationOptions
): GradualDifficulty {
    const mode = options?.mode ?? beatmap.mode;
    const mods = options?.mods;

    switch (mode) {
        case "osu":
            return createOsuGradualDifficulty(beatmap, mods);
        case "taiko":
            return createTaikoGradualDifficulty(beatmap, mods);
        case "catch":
            return createCatchGradualDifficulty(beatmap, mods);
        case "mania":
            return createManiaGradualDifficulty(beatmap, mods);
        default:
            throw new RangeError(`Unsupported game mode: "${String(mode)}".`);
    }
}

/**
 * Creates a gradual performance calculator for the target game mode.
 *
 * @param beatmap - Parsed beatmap data.
 * @param options - Optional mod configuration and mode override (defaults to `beatmap.mode`).
 * @returns Mode-specific gradual performance calculator.
 */
export function createGradualPerformance<M extends GameMode>(
    beatmap: BeatmapData,
    options: CalculationOptions<M> & { readonly mode: M }
): ModeGradualPerformanceMap[M];
export function createGradualPerformance(
    beatmap: BeatmapData,
    options?: CalculationOptions
): GradualPerformance;
export function createGradualPerformance(
    beatmap: BeatmapData,
    options?: CalculationOptions
): GradualPerformance {
    const mode = options?.mode ?? beatmap.mode;
    const mods = options?.mods;

    switch (mode) {
        case "osu":
            return createOsuGradualPerformance(beatmap, mods);
        case "taiko":
            return createTaikoGradualPerformance(beatmap, mods);
        case "catch":
            return createCatchGradualPerformance(beatmap, mods);
        case "mania":
            return createManiaGradualPerformance(beatmap, mods);
        default:
            throw new RangeError(`Unsupported game mode: "${String(mode)}".`);
    }
}