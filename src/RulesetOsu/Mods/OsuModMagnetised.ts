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

import {ModType} from "../../Enums/ModType";
import {Mod, type ModConstructor} from "../../Ruleset/Mods/Mod";
import {toF32} from "../../Utils/ConvertNumber";
import {clamp, roundHalfEven} from "../../Utils/MathUtils";
import {OsuModAutopilot} from "./OsuModAutopilot";
import {OsuModRelax} from "./OsuModRelax";

/** osu!standard Magnetised (`MG`) mod, pulling hit objects toward the cursor. */
export class OsuModMagnetised extends Mod {
    private static readonly min_strength = toF32(0.05);
    private static readonly max_strength = 1;

    private _attractionStrength: number = toF32(0.5);

    public override name = "Magnetised";
    public override acronym = "MG";
    public override description = "No need to chase the circles - your cursor is a magnet!";

    public override get type(): ModType {
        return ModType.Fun;
    }

    public override get incompatibleMods(): ModConstructor[] {
        return [OsuModAutopilot, OsuModRelax];
    }

    /**
     * Strength of the magnetic pull toward the cursor, defaulting to `0.5` as a 32-bit float.
     * Assigned values are narrowed to `float32`, clamped to `[0.05, 1]`, and rounded to `0.05` increments using round-half-to-even.
     */
    public get attractionStrength(): number {
        return this._attractionStrength;
    }

    public set attractionStrength(value: number) {
        const clamped = clamp(toF32(value), OsuModMagnetised.min_strength, OsuModMagnetised.max_strength);
        this._attractionStrength = toF32(
            roundHalfEven(Number(`${Number(clamped.toPrecision(7))}e1`) * 2) / 20
        );
    }

    /** Score multiplier decreasing linearly with {@link attractionStrength} (`0.7 - attractionStrength * 0.6`). */
    public override get scoreMultiplier(): number {
        return 0.7 - this.attractionStrength * 0.6;
    }

    /** Copies {@link attractionStrength} from another {@link OsuModMagnetised} instance. */
    public override copyFrom(source: Mod) {
        super.copyFrom(source);
        const mg = source as OsuModMagnetised;
        this._attractionStrength = mg._attractionStrength;
    }

    /** Checks whether `other` is an {@link OsuModMagnetised} instance with the same {@link attractionStrength}. */
    public override equals(other: Mod): boolean {
        return super.equals(other) && this.attractionStrength === (other as OsuModMagnetised).attractionStrength;
    }
}