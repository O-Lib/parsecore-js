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

import type {Beatmap} from "../Parse/Beatmap";
import {Slider, SliderTick} from "../RulesetOsu/Objects/Slider";
import {Spinner} from "../RulesetOsu/Objects/Spinner";
import {sum} from "./Array";
import {toInt} from "./ConvertNumber";
import {roundHalfEven} from "./MathUtils";
import {RulesetExtensions} from "./RulesetExtensions";

/**
 * Calculates the average score per hit object contributed by nested osu!standard elements:
 * slider heads, tails, and repeats (30 points each), slider ticks (10 points each),
 * and maximum theoretical spinner score.
 *
 * @param beatmap - Decoded beatmap whose hit objects are inspected.
 * @param objectLength - Total hit object count used as the denominator.
 */
export function calculateNestedScorePerObject(beatmap: Beatmap, objectLength: number): number {
    const big_tick_score = 30;
    const small_tick_score = 10;

    let amountOfBigTicks = 0;
    let amountOfSmallTicks = 0;
    let spinnerScore = 0;

    for (const hitObject of beatmap.hitObjects) {
        if (hitObject instanceof Slider) {
            amountOfBigTicks += 2 + hitObject.repeatCount;
            amountOfSmallTicks += hitObject.nestedHitObjects.filter(n => n instanceof SliderTick).length;
        } else if (hitObject instanceof Spinner)
            spinnerScore += calculateSpinnerScore(hitObject);
    }

    const sliderScore = amountOfBigTicks * big_tick_score + amountOfSmallTicks * small_tick_score;

    return (sliderScore + spinnerScore) / objectLength;
}

/**
 * Computes a beatmap's legacy osu!stable difficulty multiplier ("peppy stars") from its
 * drain duration (excluding breaks, rounded with banker's rounding) and difficulty settings.
 *
 * @param beatmap - Beatmap to evaluate.
 */
export function calculateDifficultyPeppyStars(beatmap: Beatmap): number {
    let drainLength = 0;

    const objectLength = beatmap.hitObjects.length;
    if (objectLength > 0) {
        const breakLength = sum(beatmap.breaks,
            b => toInt(roundHalfEven(b.endTime)) - toInt(roundHalfEven(b.startTime))
        );

        drainLength = toInt((
            toInt(roundHalfEven(beatmap.hitObjects.at(-1)!.startTime)) -
            toInt(roundHalfEven(beatmap.hitObjects[0].startTime)) -
            breakLength
        ) / 1000);
    }

    return RulesetExtensions.calculateDifficultyPeppyStars(beatmap.difficulty, objectLength, drainLength);
}

/**
 * Estimates the maximum legacy score achievable on a spinner at the 477 RPM spin cap,
 * awarding 100 points per full rotation and 1000 points per bonus rotation beyond completion.
 */
function calculateSpinnerScore(spinner: Spinner): number {
    const spin_score = 100;
    const bonus_spin_score = 1000;
    const maximum_rotations_per_second = 477 / 60;
    const minimum_rotations_per_second = 3;

    const secondsDuration = spinner.duration / 1000;
    const totalHalfSpinsPossible = toInt(secondsDuration * maximum_rotations_per_second * 2);
    const halfSpinsRequiredForCompletion = toInt(secondsDuration * minimum_rotations_per_second);
    const halfSpinsRequiredBeforeBonus = halfSpinsRequiredForCompletion + 3;
    const fullSpins = toInt(totalHalfSpinsPossible / 2);

    let score = 0;
    score += spin_score * fullSpins;

    let bonusSpins = toInt((totalHalfSpinsPossible - halfSpinsRequiredBeforeBonus) / 2);
    bonusSpins = Math.max(0, bonusSpins - toInt(fullSpins / 2));

    score += bonus_spin_score * bonusSpins;
    return score;
}