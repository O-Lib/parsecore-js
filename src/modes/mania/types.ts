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
 * Calculated difficulty attributes for an osu!mania beatmap (native or converted).
 */
export interface ManiaDifficultyAttributes {
    /** Game mode identifier (`"mania"`). */
    readonly mode: "mania";
    /** Normalized list of mods applied during difficulty calculation. */
    readonly mods: readonly ModSpec[];
    /** Effective playback speed multiplier (e.g. `1.5` for DT, `0.75` for HT). */
    readonly clockRate: number;

    /** Overall star rating of the beatmap with the applied mods. */
    readonly starRating: number;
    /** Maximum achievable combo, counting 1 per note plus hold ticks (`1 + floor(duration / 100)` per hold). */
    readonly maxCombo: number;

    /** Total number of playable key columns (including both stages when dual-stage is active). */
    readonly totalColumns: number;
    /** Number of regular tap notes (non-hold objects). */
    readonly noteCount: number;
    /** Number of hold notes (long notes). */
    readonly holdCount: number;
    /** Whether the beatmap was converted from osu!standard rather than authored natively for osu!mania. */
    readonly isConvert: boolean;
}

/**
 * Calculated performance points (PP) breakdown for an osu!mania score.
 */
export interface ManiaPerformanceAttributes {
    /** Game mode identifier (`"mania"`). */
    readonly mode: "mania";
    /** Total performance points after mod multipliers (NF/EZ). */
    readonly pp: number;
    /** Unmodified difficulty PP component prior to NF/EZ multipliers. */
    readonly difficulty: number;
}

/**
 * Score judgement counts used to evaluate osu!mania performance points.
 *
 * When `n320` is omitted, any remaining judgements (`noteCount + holdCount * 2 - others`)
 * are automatically assigned as MAX / 320 hits.
 */
export interface ManiaScoreInput {
    /** Number of MAX (rainbow 300 / 320) judgements; inferred from remaining hits when omitted. */
    readonly n320?: number;
    /** Number of 300 (Great) judgements. Defaults to `0`. */
    readonly n300?: number;
    /** Number of 200 (Good) judgements. Defaults to `0`. */
    readonly n200?: number;
    /** Number of 100 (Ok) judgements. Defaults to `0`. */
    readonly n100?: number;
    /** Number of 50 (Meh) judgements. Defaults to `0`. */
    readonly n50?: number;
    /** Number of misses. Defaults to `0`. */
    readonly misses?: number;
    /** When `true`, converts all misses into 320 judgements to compute hypothetical full-combo PP. */
    readonly ifFC?: boolean;
}

/**
 * Per-section peak strain values extracted during osu!mania difficulty calculation.
 */
export interface ManiaStrains {
    /** Game mode identifier (`"mania"`). */
    readonly mode: "mania";
    /** Duration of each strain section in milliseconds (400 ms in osu!mania). */
    readonly sectionLength: number;
    /** Peak combined strain value recorded for each section. */
    readonly strain: Float64Array;
}

/**
 * Structure-of-Arrays (SoA) representation of a prepared osu!mania beatmap
 * (post-conversion and sorted by start time) ready for strain evaluation.
 */
export interface ManiaPreparedMap {
    readonly count: number;
    readonly totalColumns: number;
    readonly isConvert: boolean;
    readonly maxCombo: number;
    readonly noteCount: number;
    readonly holdCount: number;
    readonly column: Uint8Array;
    readonly startTime: Float64Array;
    readonly endTime: Float64Array;
    readonly isHold: Uint8Array;
}