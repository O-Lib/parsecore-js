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

import type {IApplicableToBeatmap} from "../../Interfaces/IApplicableToBeatmap";
import type {Beatmap} from "../../Parse/Beatmap";
import {ModScoreV2} from "../../Ruleset/Mods/ModScoreV2";
import {HoldNote} from "../Objects/HoldNote";
import {Note} from "../Objects/Note";
import type {ManiaHitWindows} from "../Score/ManiaHitWindows";

/** osu!mania ScoreV2 (`SV2`) mod switching note and hold note endpoint hit windows to ScoreV2 timing rules. */
export class ManiaModScoreV2 extends ModScoreV2 implements IApplicableToBeatmap {
    /**
     * Enables {@link ManiaHitWindows.scoreV2Mod} on every {@link Note} and every {@link HoldNote} head and tail in the beatmap.
     *
     * @param beatmap - Playable mania beatmap whose hit objects are updated in place.
     */
    public applyToBeatmap(beatmap: Beatmap) {
        for (const hitObject of beatmap.hitObjects) {
            if (hitObject instanceof Note)
                (hitObject.hitWindows as ManiaHitWindows).scoreV2Mod = true;
            else if (hitObject instanceof HoldNote) {
                if (hitObject.head)
                    (hitObject.head.hitWindows as ManiaHitWindows).scoreV2Mod = true

                if (hitObject.tail)
                    (hitObject.tail.hitWindows as ManiaHitWindows).scoreV2Mod = true
            }
        }
    }
}