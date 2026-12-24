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

import {PathControlPoint} from "../Ruleset/Objects/Slider/PathControlPoint";
import {SliderPath} from "../Ruleset/Objects/Slider/SliderPath";
import type {OsuHitObject} from "../RulesetOsu/Objects/OsuHitObject";
import {Slider} from "../RulesetOsu/Objects/Slider";
import {Osu} from "../RulesetOsu/Osu";
import {Vector2} from "./Vector2";

/** Playfield coordinate transforms applied to osu!standard hit objects during beatmap generation and mod application. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class OsuHitObjectGenerationUtils {
    /**
     * Mirrors `hitObject` vertically across the osu!standard playfield (`Osu.BASE_SIZE.y - y`).
     * For sliders, also negates the `y` offset of every relative path control point and rebuilds its path.
     *
     * @param hitObject - Hit object to mutate in place.
     */
    public static reflectVerticallyAlongPlayfield(hitObject: OsuHitObject): void {
        hitObject.position = new Vector2(hitObject.position.x, Osu.BASE_SIZE.y - hitObject.y);

        if (!(hitObject instanceof Slider))
            return;

        const slider = hitObject;
        const reflectControlPoint = (point: PathControlPoint) => {
            point.position = new Vector2(point.position.x, -point.position.y);
        };

        OsuHitObjectGenerationUtils.modifySlider(slider, reflectControlPoint);
    }

    /** Clones a slider's control points, applies `modifyControlPoint` to each, and replaces its path while preserving `expectedDistance`. */
    private static modifySlider(slider: Slider, modifyControlPoint: (point: PathControlPoint) => void): void {
        const controlPoints = slider.path.controlPoints
            .map(p => new PathControlPoint(p.position, p.type));

        for (const point of controlPoints)
            modifyControlPoint(point);

        slider.path = new SliderPath(controlPoints, slider.path.expectedDistance);
    }
}