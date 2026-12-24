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

import type {Beatmap} from "../../Parse/Beatmap";
import  type {Mod, ModConstructor} from "../../Ruleset/Mods/Mod";
import {ModHidden} from "../../Ruleset/Mods/ModHidden";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import {OsuHitObject} from "../Objects/OsuHitObject";
import {Slider} from "../Objects/Slider";
import {Spinner, SpinnerTick} from "../Objects/Spinner";
import {OsuModTraceable} from "./OsuModTraceable";

/** osu!standard Hidden (`HD`) mod, hiding approach circles and adjusting hit object fade-in durations. */
export class OsuModHidden extends ModHidden {
    /** Fraction of {@link OsuHitObject.timePreempt} used as the fade-in duration (`0.4`). */
    public static readonly fade_in_duration_multiplier = 0.4;
    /** Fraction of {@link OsuHitObject.timePreempt} representing the fade-out duration (`0.3`). */
    public static readonly fade_out_duration_multiplier = 0.3;

    public override description = "Play with no approach circles and fading circles/sliders.";
    /** Whether only approach circles are hidden while hit object bodies remain visible, defaulting to `false`. */
    public onlyFadeApproachCircles: boolean = false;

    public override get incompatibleMods(): ModConstructor[] {
        return [OsuModTraceable];
    }

    /** Ranked only when {@link onlyFadeApproachCircles} is `false`. */
    public override get ranked(): boolean {
        return !this.onlyFadeApproachCircles
    }

    /** Score multiplier of `1.04`, reduced by `0.02` when {@link onlyFadeApproachCircles} is enabled. */
    public override get scoreMultiplier(): number {
        let value = 1.04

        if (this.onlyFadeApproachCircles)
            value -= 0.02

        return value
    }

    /** Copies {@link onlyFadeApproachCircles} from another {@link OsuModHidden} instance. */
    public override copyFrom(source: Mod) {
        super.copyFrom(source);
        const hd = source as OsuModHidden
        this.onlyFadeApproachCircles = hd.onlyFadeApproachCircles
    }

    /** Checks whether `other` is an {@link OsuModHidden} instance with the same {@link onlyFadeApproachCircles} setting. */
    public override equals(other: Mod): boolean {
        return super.equals(other) && this.onlyFadeApproachCircles === (other as OsuModHidden).onlyFadeApproachCircles;
    }

    /** Identifies {@link firstObject} and adjusts {@link OsuHitObject.timeFadeIn} recursively across all osu!standard hit objects in `beatmap`. */
    public override applyToBeatmap(beatmap: Beatmap) {
        super.applyToBeatmap(beatmap);

        for (const hitObject of beatmap.hitObjects.filter(h => h instanceof OsuHitObject))
            this.applyFadeInAdjustment(hitObject);
    }

    /** Excludes {@link Spinner} and {@link SpinnerTick} objects from serving as {@link firstObject}. */
    protected override isFirstAdjustableObject(hitObject: HitObject): boolean {
        return !(hitObject instanceof Spinner || hitObject instanceof SpinnerTick);
    }

    /**
     * Sets `timeFadeIn` to `timePreempt * fade_in_duration_multiplier` on non-slider objects
     * and recurses through nested {@link OsuHitObject} instances (including nested objects inside sliders).
     */
    private applyFadeInAdjustment(hitObject: OsuHitObject): void {
        if (!(hitObject instanceof Slider))
            hitObject.timeFadeIn = hitObject.timePreempt * OsuModHidden.fade_in_duration_multiplier;

        for (const nested of hitObject.nestedHitObjects.filter(n => n instanceof OsuHitObject))
            this.applyFadeInAdjustment(nested);
    }
}