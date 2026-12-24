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

import type {ModType} from "../Enums/ModType";
import type {Mod} from "../Ruleset/Mods/Mod";

/** Metadata and factory contract shared by all gameplay mods. */
export interface IMod {
    /** Short uppercase code identifying the mod (for example, `"HD"`, `"DT"`, or `"HR"`). */
    readonly acronym: string;
    /** Full display name of the mod. */
    readonly name: string;
    /** Brief human-readable summary of the mod's effect. */
    readonly description: string;
    /** Gameplay category this mod belongs to. */
    readonly type: ModType;
    /** Whether scores set with this mod qualify as ranked. */
    readonly ranked: boolean;

    /** Instantiates a fresh default copy of this mod. */
    createMod(): Mod;
}