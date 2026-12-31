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

import type {BakedCurve} from "../../core/curve/slider-curve";
import type {ModSpec} from "../../core/mods";

/** Numeric discriminant tags for osu!standard hit object kinds stored in SoA typed arrays. */
export const OsuObjectKind = {
    /** Standard hit circle. */
    Circle: 0,
    /** Slider with curve path, ticks, and optional repeats. */
    Slider: 1,
    /** Spinner (or converted hold note). */
    Spinner: 2
} as const;
/** Union of valid {@link OsuObjectKind} numeric discriminant values. */
export type OsuObjectKind = (typeof OsuObjectKind)[keyof typeof OsuObjectKind]

/**
 * Full difficulty calculation output for an osu!standard beatmap under a specific mod combination.
 *
 * All timing windows and approach/overall difficulty values reflect the effective clock rate
 * (e.g., Double Time or Half Time) unless otherwise noted.
 */
export interface OsuDifficultyAttributes {
    /** Ruleset identifier, always `"osu"`. */
    readonly mode: "osu";
    /** Normalized list of mods applied during difficulty calculation. */
    readonly mods: readonly ModSpec[];
    /** Effective playback speed multiplier (e.g., `1.5` for DT, `0.75` for HT). */
    readonly clockRate: number;

    /** Overall osu!standard star rating combining aim, speed, reading, and flashlight. */
    readonly starRating: number;
    /** Maximum achievable combo across all circles, sliders (head/ticks/repeats/tail), and spinners. */
    readonly maxCombo: number;
    /** Rated aim skill difficulty value (including slider travel). */
    readonly aimDifficulty: number;
    /** Sigmoid-weighted count of sliders whose aim strain is near the map's peak slider strain. */
    readonly aimDifficultSliderCount: number;
    /** Rated tapping speed and rhythm skill difficulty value. */
    readonly speedDifficulty: number;
    /** Sigmoid-weighted count of objects contributing significantly to speed difficulty. */
    readonly speedNoteCount: number;
    /** Rated Flashlight skill difficulty value; only populated when the Flashlight (`FL`) mod is active. */
    readonly flashlightDifficulty?: number;
    /** Rated reading skill difficulty value (density, low AR/high AR preempt, and Hidden). */
    readonly readingDifficulty: number;
    /** Ratio of aim difficulty without sliders to full aim difficulty (`0..1`, or `1` if aim is zero). */
    readonly sliderFactor: number;
    /** Ratio of top-weighted slider aim strains to remaining top-weighted non-slider aim strains. */
    readonly aimTopWeightedSliderFactor: number;
    /** Ratio of top-weighted slider speed strains to remaining top-weighted non-slider speed strains. */
    readonly speedTopWeightedSliderFactor: number;
    /** Effective count of high-strain aim peaks, used to scale aim miss penalties. */
    readonly aimDifficultStrainCount: number;
    /** Effective count of high-strain speed objects, used to scale speed miss penalties. */
    readonly speedDifficultStrainCount: number;
    /** Effective count of high-strain reading notes, used to scale reading miss penalties. */
    readonly readingDifficultNoteCount: number;
    /** Average legacy ScoreV1 nested score (slider ticks/repeats/ends and spinner spins) per hit object. */
    readonly nestedScorePerObject: number;
    /** Legacy osu!stable "peppy stars" difficulty multiplier used in ScoreV1 combo scoring. */
    readonly legacyScoreBaseMultiplier: number;
    /** Simulated maximum ScoreV1 combo-bonus score assuming a full combo with all 300s. */
    readonly maximumLegacyComboScore: number;
    /** Number of hit circles in the beatmap. */
    readonly hitCircleCount: number;
    /** Number of sliders in the beatmap. */
    readonly sliderCount: number;
    /** Number of spinners in the beatmap. */
    readonly spinnerCount: number;

    /** Clock-rate-adjusted effective Approach Rate (AR). */
    readonly approachRate: number;
    /** Clock-rate-adjusted effective Overall Difficulty (OD). */
    readonly overallDifficulty: number;
    /** Effective HP drain rate after difficulty-modifying mods (HR/EZ/DA). */
    readonly drainRate: number;
    /** Clock-rate-adjusted half-window in milliseconds for a 300 (Great) judgement. */
    readonly greatHitWindow: number;
    /** Clock-rate-adjusted half-window in milliseconds for a 100 (Ok) judgement. */
    readonly okHitWindow: number;
    /** Clock-rate-adjusted half-window in milliseconds for a 50 (Meh) judgement. */
    readonly mehHitWindow: number;
    /** Total number of slider large ticks (slider ticks plus repeat reversals). */
    readonly largeTickCount: number;
}

/**
 * Performance points (PP) breakdown and diagnostic miss/sliderbreak estimates for an osu!standard score.
 */
export interface OsuPerformanceAttributes {
    /** Ruleset identifier, always `"osu"`. */
    readonly mode: "osu";
    /** Total performance points (PP) awarded for the score. */
    readonly pp: number;
    /** Aim PP component. */
    readonly aim: number;
    /** Tapping speed PP component. */
    readonly speed: number;
    /** Accuracy PP component. */
    readonly accuracy: number;
    /** Flashlight PP component (`0` when Flashlight mod is not active). */
    readonly flashlight: number;
    /** Reading PP component. */
    readonly reading: number;
    /** Final effective miss count used for penalties (combining actual misses and estimated breaks). */
    readonly effectiveMissCount: number;
    /** Estimated tapping timing standard deviation in milliseconds used for speed accuracy scaling. */
    readonly speedDeviation?: number;
    /** Miss count estimated from max combo shortfall relative to the full-combo threshold. */
    readonly comboBasedEstimatedMissCount: number;
    /** Miss count estimated from legacy ScoreV1 total score; only set when Classic score estimation ran. */
    readonly scoreBasedEstimatedMissCount?: number;
    /** Estimated number of non-miss mistakes (100s/50s) that were aim-related sliderbreaks in Classic mode. */
    readonly aimEstimatedSliderBreaks: number;
    /** Estimated number of non-miss mistakes (100s/50s) that were speed-related sliderbreaks in Classic mode. */
    readonly speedEstimatedSliderBreaks: number;
}

/**
 * Score statistics provided to osu!standard performance calculation.
 *
 * All fields are optional; omitted counts default to a full-combo SS (all 300s, full slider tails/ticks).
 */
export interface OsuScoreInput {
    /** Highest combo achieved in the play (clamped to `[0, attrs.maxCombo]`). */
    readonly maxCombo?: number;
    /** Number of 300 (Great) judgements; inferred from remaining objects if omitted. */
    readonly n300?: number;
    /** Number of 100 (Ok) judgements (defaults to `0`). */
    readonly n100?: number;
    /** Number of 50 (Meh) judgements (defaults to `0`). */
    readonly n50?: number;
    /** Number of misses (defaults to `0`). */
    readonly misses?: number;
    /** Number of slider tails successfully hit in lazer scoring (defaults to `attrs.sliderCount`). */
    readonly sliderTailHits?: number;
    /** Number of slider large ticks hit in lazer scoring; inferred from `largeTickMisses` if omitted. */
    readonly largeTickHits?: number;
    /** Number of slider large ticks missed in lazer scoring (defaults to `0`). */
    readonly largeTickMisses?: number;

    /** Explicit accuracy override in `[0, 1]`; when omitted, inferred from judgement counts. */
    readonly accuracy?: number;
    /** Legacy ScoreV1 total score used for Classic-mod score-based miss estimation. */
    readonly legacyTotalScore?: number;

    /** When `true`, simulates a full combo by converting all misses to 300s and restoring max combo. */
    readonly ifFC?: boolean;
}

/**
 * Per-object or per-section strain curves exported for visualization or graphing.
 */
export interface OsuStrains {
    /** Ruleset identifier, always `"osu"`. */
    readonly mode: "osu";
    /** Nominal strain section length in milliseconds (400 ms). */
    readonly sectionLength: number;
    /** Per-difficulty-object aim strain values (including slider travel). */
    readonly aim: Float64Array;
    /** Per-difficulty-object aim strain values ignoring slider travel. */
    readonly aimNoSliders: Float64Array;
    /** Per-difficulty-object speed strain values (multiplied by rhythm). */
    readonly speed: Float64Array;
    /** Per-difficulty-object reading strain values. */
    readonly reading: Float64Array;
    /** Per-section peak Flashlight strains; only present when the Flashlight (`FL`) mod is active. */
    readonly flashlight?: Float64Array;
}

/**
 * Internal Structure-of-Arrays (SoA) representation of a prepared osu!standard beatmap.
 *
 * Positions are stored in float32 (`Float32Array`) in osu!px (`512x384` playfield) to match
 * osu! C# `Vector2` rounding, while times and slider kinematics are stored in float64 (ms and osu!px/ms).
 */
export interface OsuPreparedMap {
    readonly count: number;
    readonly kind: Uint8Array;
    readonly startTime: Float64Array;
    readonly endTime: Float64Array;
    readonly spanDuration: Float64Array;
    readonly velocity: Float64Array;
    readonly tickDistance: Float64Array;
    readonly repeats: Int32Array;
    readonly x: Float32Array;
    readonly y: Float32Array;
    readonly endX: Float32Array;
    readonly endY: Float32Array;
    readonly stackHeight: Int32Array;
    readonly stackedX: Float32Array;
    readonly stackedY: Float32Array;
    readonly stackedEndX: Float32Array;
    readonly stackedEndY: Float32Array;
    readonly curves: (BakedCurve | undefined)[];
    readonly sliderTickCount: Int32Array;
    readonly sliderComboCount: Int32Array;
    readonly scale: number;
    readonly radius: number;
    readonly timePreempt: number;
    readonly timeFadeIn: number;
    readonly greatWindowFull: number;
    readonly hitCircleCount: number;
    readonly sliderCount: number;
    readonly spinnerCount: number;
    readonly maxCombo: number;
    readonly largeTickCount: number;
}