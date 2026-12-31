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

import type {ModSpec} from "../../core/mods";

/**
 * Palpable (combo-bearing) hit-object categories used in osu!catch difficulty calculation.
 * Tiny droplets and banana shower items are excluded because they do not affect combo or movement strain.
 */
export const CatchObjectKind = {
    /** A standard fruit (from a hit circle or a juice stream head/repeat/tail). */
    Fruit: 0,
    /** A large droplet (from a juice stream slider tick). */
    Droplet: 1
} as const;
/** Numeric discriminant representing a palpable osu!catch hit object. */
export type CatchObjectKind = (typeof CatchObjectKind)[keyof typeof CatchObjectKind];

/**
 * Difficulty calculation output for an osu!catch beatmap under a specific mod combination.
 */
export interface CatchDifficultyAttributes {
    /** Ruleset identifier, always `"catch"`. */
    readonly mode: "catch";
    /** Normalized list of mods applied during difficulty calculation. */
    readonly mods: readonly ModSpec[];
    /** Playback speed multiplier (e.g., `1.5` for DT/NC, `0.75` for HT). */
    readonly clockRate: number;

    /** Final osu!catch star rating derived from peak movement strain. */
    readonly starRating: number;
    /** Maximum achievable combo (`fruitCount + dropletCount`). */
    readonly maxCombo: number;

    /** Effective approach rate after applying difficulty mods and clock rate scaling. */
    readonly approachRate: number;
    /** Total number of catchable fruits (hit circles plus juice stream heads, repeats, and tails). */
    readonly fruitCount: number;
    /** Total number of large droplets (slider ticks along juice streams). */
    readonly dropletCount: number;
    /** Total number of tiny droplets (non-combo droplets spawned between juice stream events). */
    readonly tinyDropletCount: number;
}

/**
 * Performance point (PP) calculation output for an osu!catch score.
 */
export interface CatchPerformanceAttributes {
    /** Ruleset identifier, always `"catch"`. */
    readonly mode: "catch";
    /** Final calculated performance points (PP) value. */
    readonly pp: number;
}

/**
 * Optional score statistics supplied when calculating osu!catch performance points.
 * Omitted fields default to a full-combo play (SS) based on the beatmap's difficulty attributes.
 */
export interface CatchScoreInput {
    /** Highest combo achieved in the play. Defaults to the beatmap's `maxCombo`. */
    readonly maxCombo?: number;
    /** Number of fruits caught. Defaults to `max(0, fruitCount - misses)`. */
    readonly fruits?: number;
    /** Number of large droplets caught. Defaults to `max(0, dropletCount - dropletMisses)`. */
    readonly droplets?: number;
    /** Number of tiny droplets caught. Defaults to `max(0, tinyDropletCount - tinyDropletMisses)`. */
    readonly tinyDroplets?: number;
    /** Number of missed tiny droplets (affects accuracy only, not combo). Defaults to `0`. */
    readonly tinyDropletMisses?: number;
    /** Number of missed large droplets (counts toward combo-breaking misses). Defaults to `0`. */
    readonly dropletMisses?: number;
    /** Number of missed fruits. Defaults to `0`. */
    readonly misses?: number;
    /**
     * When `true`, simulates a full-combo score by restoring full `maxCombo` and converting
     * fruit and large droplet misses into caught hits (tiny droplet misses are preserved).
     */
    readonly ifFC?: boolean;
}

/**
 * Time-series strain peaks across an osu!catch beatmap, bucketed into fixed-length sections.
 */
export interface CatchStrains {
    /** Ruleset identifier, always `"catch"`. */
    readonly mode: "catch";
    /** Duration of each strain histogram section in milliseconds (`750` ms in osu!catch). */
    readonly sectionLength: number;
    /** Peak movement strain recorded in each section. */
    readonly movement: Float64Array;
}

/**
 * Processed osu!catch beatmap stored in a Structure-of-Arrays (SoA) layout over palpable objects
 * (fruits and large droplets), sorted chronologically and annotated with hyperdash metadata.
 */
export interface CatchPreparedMap {
    readonly count: number;
    readonly kind: Uint8Array;
    readonly startTime: Float64Array;
    readonly effectiveX: Float32Array;
    readonly hyperDash: Uint8Array;
    readonly distanceToHyperDash: Float32Array;
    readonly halfCatcherWidth: number;
    readonly fruitCount: number;
    readonly dropletCount: number;
    readonly tinyDropletCount: number;
    readonly maxCombo: number;
}