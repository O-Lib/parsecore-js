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

import type {ModConstructor} from "../../Ruleset/Mods/Mod";
import {ModRelax} from "../../Ruleset/Mods/ModRelax";
import {OsuModAutopilot} from "./OsuModAutopilot";
import {OsuModMagnetised} from "./OsuModMagnetised";

/** osu!standard Relax (`RX`) mod, automating clicking and tapping so the player only aims. */
export class OsuModRelax extends ModRelax {
    public override description = "You don't need to click. Give your clicking/tapping fingers a break from the heat of things.";

    public override get incompatibleMods(): ModConstructor[] {
        return super.incompatibleMods.concat([OsuModAutopilot, OsuModMagnetised]);
    }

    public override get scoreMultiplier(): number {
        return 0.1
    }
}