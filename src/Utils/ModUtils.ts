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

import {isApplicableToRate} from "../Interfaces/IApplicableToRate";
import type {Mod} from "../Ruleset/Mods/Mod";

/** Helper utilities for inspecting and applying collections of mods. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class ModUtils {
    /**
     * Computes the effective playback rate multiplier at time `0` by sequentially applying
     * all mods in `mods` that implement `IApplicableToRate`.
     *
     * @param mods - Active mods to evaluate.
     * @returns Combined playback speed multiplier (defaults to `1` when no rate-modifying mods are present).
     */
    public static calculateRateWithMods(mods: Mod[]): number {
        let rate = 1

        for (const mod of mods.filter(m => isApplicableToRate(m)))
            rate = mod.applyToRate(0, rate)

        return rate
    }
}