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

import {DifficultyAttributes, PerformanceAttributes} from "../../Ruleset/Difficulty/Attributes";
import type {Mod} from "../../Ruleset/Mods/Mod";

/** Difficulty breakdown produced for an osu!standard beatmap under a specific set of mods. */
export class OsuDifficultyAttributes extends DifficultyAttributes {
    /**
     * Creates a set of osu!standard difficulty attributes.
     *
     * @param mods - Mods applied when computing these attributes.
     * @param starRating - Combined star rating for the beatmap.
     * @param maxCombo - Maximum achievable combo on the beatmap.
     * @param aimDifficulty - Aim skill rating, including slider movement.
     * @param aimDifficultSliderCount - Weighted estimate of sliders that contribute significantly to aim difficulty.
     * @param speedDifficulty - Speed skill rating, reflecting tapping and rhythm strain.
     * @param speedNoteCount - Effective number of notes that meaningfully contribute to speed difficulty.
     * @param flashlightDifficulty - Flashlight skill rating, present only when the Flashlight mod is active.
     * @param readingDifficulty - Reading skill rating, accounting for visual density and approach rate.
     * @param sliderFactor - Ratio between sliderless aim rating and full aim rating (`1` when aim difficulty is zero).
     * @param aimTopWeightedSliderFactor - Proportion of top-weighted aim strains coming from sliders relative to other objects.
     * @param speedTopWeightedSliderFactor - Proportion of top-weighted speed strains coming from sliders relative to other objects.
     * @param aimDifficultStrainCount - Number of high-strain sections driving the aim rating.
     * @param speedDifficultStrainCount - Number of high-difficulty objects driving the speed rating.
     * @param readingDifficultNoteCount - Number of high-difficulty notes driving the reading rating.
     * @param nestedScorePerObject - Average legacy score earned from slider ticks and repeats per hit object.
     * @param legacyScoreBaseMultiplier - Legacy difficulty multiplier used when reconstructing classic scores.
     * @param maximumLegacyComboScore - Simulated maximum combo-based score in the legacy scoring system.
     * @param hitCircleCount - Total number of hit circles in the beatmap.
     * @param sliderCount - Total number of sliders in the beatmap.
     * @param spinnerCount - Total number of spinners in the beatmap.
     */
    constructor(
        mods: Mod[] = [],
        starRating: number = 0,
        maxCombo: number = 0,
        public aimDifficulty: number = 0,
        public aimDifficultSliderCount: number = 0,
        public speedDifficulty: number = 0,
        public speedNoteCount: number = 0,
        public flashlightDifficulty?: number,
        public readingDifficulty: number = 0,
        public sliderFactor: number = 0,
        public aimTopWeightedSliderFactor: number = 0,
        public speedTopWeightedSliderFactor: number = 0,
        public aimDifficultStrainCount: number = 0,
        public speedDifficultStrainCount: number = 0,
        public readingDifficultNoteCount: number = 0,
        public nestedScorePerObject: number = 0,
        public legacyScoreBaseMultiplier: number = 0,
        public maximumLegacyComboScore: number = 0,
        public hitCircleCount: number = 0,
        public sliderCount: number = 0,
        public spinnerCount: number = 0,
    ) {
        super(mods, starRating);
        this.maxCombo = maxCombo;
    }
}

/** Performance point (pp) breakdown and estimated mistake metrics for an osu!standard score. */
export class OsuPerformanceAttributes extends PerformanceAttributes {
    /**
     * Creates a set of osu!standard performance attributes.
     *
     * @param pp - Total performance points awarded for the score.
     * @param aim - Performance points contributed by aim.
     * @param speed - Performance points contributed by speed.
     * @param accuracy - Performance points contributed by accuracy.
     * @param flashlight - Performance points contributed by the Flashlight mod (`0` when inactive).
     * @param reading - Performance points contributed by reading.
     * @param effectiveMissCount - Miss count used in pp penalties after incorporating estimated slider breaks and mod adjustments.
     * @param speedDeviation - Estimated tapping timing deviation in milliseconds, or `undefined` when no successful hits exist.
     * @param comboBasedEstimatedMissCount - Miss count estimated from max combo drop and slider statistics.
     * @param scoreBasedEstimatedMissCount - Miss count inferred from legacy total score simulation, when available.
     * @param aimEstimatedSliderBreaks - Estimated slider breaks attributed to aim-heavy sliders on classic scores.
     * @param speedEstimatedSliderBreaks - Estimated slider breaks attributed to speed-heavy sliders on classic scores.
     */
    constructor(
        pp: number,
        public aim: number = 0,
        public speed: number = 0,
        public accuracy: number = 0,
        public flashlight: number = 0,
        public reading: number = 0,
        public effectiveMissCount: number = 0,
        public speedDeviation?: number,
        public comboBasedEstimatedMissCount: number = 0,
        public scoreBasedEstimatedMissCount?: number,
        public aimEstimatedSliderBreaks: number = 0,
        public speedEstimatedSliderBreaks: number = 0
    ) {
        super(pp);
    }
}