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

/** Discriminant enum for converted osu!taiko object categories. */
export const TaikoObjectKind = {
    /** Standard drum hit (Don or Kat). */
    Hit: 0,
    /** Continuous drum roll converted from a long slider. */
    DrumRoll: 1,
    /** Swell (denden) converted from a spinner or hold note. */
    Swell: 2
} as const;
/** Numeric kind of an osu!taiko object (`Hit`, `DrumRoll`, or `Swell`). */
export type TaikoObjectKind = (typeof TaikoObjectKind)[keyof typeof TaikoObjectKind];

/** Discriminant enum for osu!taiko drum hit colours. */
export const TaikoHitType = {
    /** Inner drum surface (Don / red). */
    Centre: 0,
    /** Outer drum rim (Kat / blue). */
    Rim: 1
} as const;
/** Numeric drum hit colour (`Centre` or `Rim`). */
export type TaikoHitType = (typeof TaikoHitType)[keyof typeof TaikoHitType];

/** Difficulty calculation output for an osu!taiko beatmap. */
export interface TaikoDifficultyAttributes {
    /** Ruleset identifier (`"taiko"`). */
    readonly mode: "taiko";
    /** Canonical list of mods applied during difficulty calculation. */
    readonly mods: readonly ModSpec[];
    /** Effective playback speed multiplier (e.g., `1.5` for DT, `0.75` for HT). */
    readonly clockRate: number;

    /** Overall osu!taiko star rating. */
    readonly starRating: number;
    /** Maximum achievable combo (total number of {@link TaikoObjectKind.Hit} objects). */
    readonly maxCombo: number;
    /** Combined mechanical difficulty rating (`colourDifficulty + staminaDifficulty`). */
    readonly mechanicalDifficulty: number;
    /** Portion of star rating attributed to rhythm changes and interval complexity. */
    readonly rhythmDifficulty: number;
    /** Portion of star rating attributed to scroll-speed and density reading. */
    readonly readingDifficulty: number;
    /** Portion of star rating attributed to colour switching and pattern complexity. */
    readonly colourDifficulty: number;
    /** Portion of star rating attributed to tapping speed and stamina strain. */
    readonly staminaDifficulty: number;
    /** Proportion of stamina strain arising from single-colour streams, raised to the 5th power. */
    readonly monoStaminaFactor: number;
    /** Ratio of average object strain to top-5% object strain, measuring difficulty uniformity. */
    readonly consistencyFactor: number;
    /** Effective count of top-weighted stamina strains, used to scale length bonuses. */
    readonly staminaTopStrains: number;

    /** Half-width of the GREAT (300) timing window in milliseconds, adjusted for {@link clockRate}. */
    readonly greatHitWindow: number;
    /** Half-width of the OK (100) timing window in milliseconds, adjusted for {@link clockRate}. */
    readonly okHitWindow: number;
    /** Whether the beatmap was converted from another osu! game mode. */
    readonly isConvert: boolean;
}

/** Performance point (PP) calculation output for an osu!taiko play. */
export interface TaikoPerformanceAttributes {
    /** Ruleset identifier (`"taiko"`). */
    readonly mode: "taiko";
    /** Total performance points (`difficulty + accuracy`). */
    readonly pp: number;
    /** Difficulty PP component derived from star rating, misses, mods, and estimated UR. */
    readonly difficulty: number;
    /** Accuracy PP component derived from estimated unstable rate and star rating. */
    readonly accuracy: number;
    /**
     * Estimated unstable rate (`10 * sigma` in ms) derived from a Wilson lower bound on GREAT
     * accuracy, or `undefined` when no GREATs were hit or the hit window is non-positive.
     */
    readonly estimatedUnstableRate?: number;
}

/** Optional score statistics used when calculating osu!taiko performance points. */
export interface TaikoScoreInput {
    /** Number of GREAT (300) judgements. Defaults to remaining hits from `maxCombo` when omitted. */
    readonly n300?: number;
    /** Number of OK (100) judgements. Defaults to `0`. */
    readonly n100?: number;
    /** Number of MEH (50) judgements (accepted for score compatibility). Defaults to `0`. */
    readonly n50?: number;
    /** Number of misses. Defaults to `0`. */
    readonly misses?: number;
    /** When `true`, converts all misses into GREAT judgements to compute "if FC" PP. */
    readonly ifFC?: boolean;
}

/** Per-section peak strain curves produced by osu!taiko difficulty calculation. */
export interface TaikoStrains {
    /** Ruleset identifier (`"taiko"`). */
    readonly mode: "taiko";
    /** Duration of each strain section bucket in milliseconds (`400` ms). */
    readonly sectionLength: number;
    /** Peak rhythm strain per section. */
    readonly rhythm: Float64Array;
    /** Peak reading strain per section. */
    readonly reading: Float64Array;
    /** Peak colour strain per section. */
    readonly colour: Float64Array;
    /** Peak overall stamina strain per section. */
    readonly stamina: Float64Array;
    /** Peak single-colour (mono) stamina strain per section. */
    readonly singleColourStamina: Float64Array;
}

/**
 * Structure-of-Arrays (SoA) representation of an osu!taiko beatmap after ruleset conversion and
 * timing lookup, ready for difficulty preprocessing.
 */
export interface TaikoPreparedMap {
    readonly count: number;
    readonly kind: Uint8Array;
    readonly hitType: Uint8Array;
    readonly isStrong: Uint8Array;
    readonly startTime: Float64Array;
    readonly endTime: Float64Array;
    readonly scrollSpeed: Float64Array;
    readonly beatLength: Float64Array;
    readonly sliderMultiplier: number;
    readonly maxCombo: number;
    readonly isConvert: boolean;
    readonly isOsuConvert: boolean;
}