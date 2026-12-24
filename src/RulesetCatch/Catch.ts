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

import type {IBeatmapConverter} from "../Interfaces/IBeatmapConverter";
import type {IBeatmapProcessor} from "../Interfaces/IBeatmapProcessor";
import type {ILegacyRuleset} from "../Interfaces/ILegacyRuleset";
import type {ILegacyScoreSimulator} from "../Interfaces/ILegacyScoreSimulator";
import type {Beatmap} from "../Parse/Beatmap";
import {BeatmapDifficulty} from "../Parse/Sections/BeatmapDifficulty";
import {Ruleset} from "../Ruleset/Ruleset";
import {HitResult} from "../Ruleset/Score/HitResult";
import {toF32} from "../Utils/ConvertNumber";
import {RulesetExtensions} from "../Utils/RulesetExtensions";
import {Vector2} from "../Utils/Vector2";
import {CatchBeatmapConverter, CatchBeatmapProcessor} from "./Beatmaps";
import {CatchLegacyScoreSimulator} from "./Score/CatchLegacyScoreSimulator";

/** osu!catch ruleset definition, exposing playfield dimensions, catcher sizing formulas, beatmap conversion and processing, and legacy scoring helpers. */
export class Catch extends Ruleset implements ILegacyRuleset {
    /** Horizontal width of the osu!catch playfield, in osu!pixels. */
    public static readonly width = 512;
    /** Vertical height of the osu!catch playfield, in osu!pixels. */
    public static readonly height = 384;
    /** Unscaled catcher plate width before circle-size scaling and catch-range trimming, stored as a 32-bit float in osu!pixels. */
    public static readonly base_size = toF32(106.75);
    /** Fraction of the visual catcher width that counts as the active catchable area (`0.8` as a 32-bit float). */
    public static readonly allowed_catch_range = toF32(0.8);
    /** Base catcher movement speed while dashing, in osu!pixels per millisecond. */
    public static readonly base_dash_speed = 1;

    public override get shortName(): string {
        return "fruits";
    }

    public override get name(): string {
        return "osu!catch";
    }

    /** Legacy numeric ruleset identifier for osu!catch (`2`). */
    public get legacyID(): number {
        return 2;
    }

    public override createBeatmapConverter(beatmap: Beatmap): IBeatmapConverter {
        return new CatchBeatmapConverter(beatmap);
    }

    public override createBeatmapProcessor(beatmap: Beatmap): IBeatmapProcessor | undefined {
        return new CatchBeatmapProcessor(beatmap);
    }

    /** Creates an osu!catch legacy score simulator ({@link CatchLegacyScoreSimulator}). */
    public createLegacyScoreSimulator(): ILegacyScoreSimulator {
        return new CatchLegacyScoreSimulator();
    }

    /**
     * Returns the osu!catch base score for a {@link HitResult}: `300` for {@link HitResult.Great},
     * {@link HitResult.LargeTickHit}, and {@link HitResult.SmallTickHit}, `200` for {@link HitResult.LargeBonus},
     * falling back to {@link Ruleset.getBaseScoreForResult} for all other results.
     *
     * @param hitResult - Judgement outcome to look up.
     */
    public static override getBaseScoreForResult(hitResult: HitResult): number {
        switch (hitResult) {
            case HitResult.Great:
            case HitResult.LargeTickHit:
            case HitResult.SmallTickHit:
                return 300;

            case HitResult.LargeBonus:
                return 200;
        }

        return Ruleset.getBaseScoreForResult(hitResult);
    }

    /**
     * Calculates the effective catchable width of the catcher from a precomputed scale vector,
     * applying single-precision (`float32`) multiplication with {@link base_size} and {@link allowed_catch_range}.
     *
     * @param scale - Catcher scale vector whose horizontal magnitude (`|scale.x|`) determines the width.
     * @returns Catchable width in osu!pixels.
     */
    public static calculateCatchWidth(scale: Vector2): number;
    /**
     * Calculates the effective catchable width of the catcher for a beatmap's circle size.
     *
     * @param difficulty - Beatmap difficulty providing `circleSize`.
     * @returns Catchable width in osu!pixels.
     */
    public static calculateCatchWidth(difficulty: BeatmapDifficulty): number
    public static calculateCatchWidth(a: Vector2 | BeatmapDifficulty): number {
        if (a instanceof BeatmapDifficulty)
            return Catch.calculateCatchWidth(Catch.calculateScale(a));

        return toF32(toF32(Catch.base_size * Math.abs(a.x)) * Catch.allowed_catch_range);
    }

    /** Computes the catcher scale vector as twice the base circle-size scale derived from `difficulty.circleSize`. */
    private static calculateScale(difficulty: BeatmapDifficulty): Vector2 {
        return new Vector2(RulesetExtensions.calculateScaleFromCircleSize(difficulty.circleSize) * 2);
    }
}
