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
import {ModRelax} from "../../Ruleset/Mods/ModRelax";
import {ModTouchDevice} from "../../Ruleset/Mods/ModTouchDevice";
import {OsuModMagnetised} from "./OsuModMagnetised";
import {OsuModSpunOut} from "./OsuModSpunOut";

/** osu!standard Autopilot (`AP`) mod, automating cursor movement so the player only taps to the rhythm. */
export class OsuModAutopilot extends Mod {
    public override name = "Autopilot";
    public override acronym = "AP";
    public override description = "Automatic cursor movement - just follow the rhythm.";

    public override get type(): ModType {
        return ModType.Automation;
    }

    public override get incompatibleMods(): ModConstructor[] {
        return [ModRelax, OsuModMagnetised, ModTouchDevice, OsuModSpunOut];
    }

    public override get scoreMultiplier(): number {
        return 0.1;
    }
}