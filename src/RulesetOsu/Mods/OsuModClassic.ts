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

import type {IApplicableToHitObject} from "../../Interfaces/IApplicableToHitObject";
import  type {Mod} from "../../Ruleset/Mods/Mod";
import {ModClassic} from "../../Ruleset/Mods/ModClassic";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import {Slider} from "../Objects/Slider";

/** osu!standard Classic (`CL`) mod, emulating legacy osu! slider head judgement behavior. */
export class OsuModClassic extends ModClassic implements IApplicableToHitObject {
    /** Whether sliders use legacy head judgement without timing accuracy requirements, defaulting to `true`. */
    public noSliderHeadAccuracy: boolean = true;

    public override get scoreMultiplier(): number {
        return 0.985;
    }

    /** Copies {@link noSliderHeadAccuracy} from another {@link OsuModClassic} instance. */
    public override copyFrom(source: Mod) {
        super.copyFrom(source);
        const cl = source as OsuModClassic
        this.noSliderHeadAccuracy = cl.noSliderHeadAccuracy
    }

    /** Checks whether `other` is an {@link OsuModClassic} instance with the same {@link noSliderHeadAccuracy} setting. */
    public override equals(other: Mod): boolean {
        return super.equals(other) && this.noSliderHeadAccuracy === (other as OsuModClassic).noSliderHeadAccuracy;
    }

    /** Sets {@link Slider.isClassicSlider} to {@link noSliderHeadAccuracy} when `hitObject` is a {@link Slider}. */
    public applyToHitObject(hitObject: HitObject) {
        if (hitObject instanceof Slider)
            hitObject.isClassicSlider = this.noSliderHeadAccuracy;
    }
}