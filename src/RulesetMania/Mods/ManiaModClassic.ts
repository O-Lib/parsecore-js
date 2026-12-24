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
import {ModClassic} from "../../Ruleset/Mods/ModClassic";
import {Mania} from "../Mania";
import {HoldNote} from "../Objects/HoldNote";
import {Note} from "../Objects/Note";
import type {ManiaHitWindows} from "../Score/ManiaHitWindows";

/** osu!mania Classic (`CL`) mod restoring osu!stable hit window timing rules for notes and hold note endpoints. */
export class ManiaModClassic extends ModClassic implements IApplicableToBeatmap {
    /**
     * Marks every {@link Note} and {@link HoldNote} head/tail {@link ManiaHitWindows} as using classic timing rules
     * and sets {@link ManiaHitWindows.isConvert} based on whether the beatmap originated outside osu!mania.
     *
     * @param beatmap - Playable mania beatmap whose hit objects are updated in place.
     */
    public applyToBeatmap(beatmap: Beatmap) {
        const isConvert = !beatmap.beatmapInfo.ruleset.equals(new Mania().rulesetInfo);

        for (const hitObject of beatmap.hitObjects) {
            if (hitObject instanceof Note) {
                const hitWindows = hitObject.hitWindows as ManiaHitWindows;
                hitWindows.isConvert = isConvert;
                hitWindows.classicMod = true;
            } else if (hitObject instanceof HoldNote) {
                if (hitObject.head) {
                    const hitWindows = hitObject.head.hitWindows as ManiaHitWindows

                    hitWindows.isConvert = isConvert
                    hitWindows.classicMod = true
                }

                if (hitObject.tail) {
                    const hitWindows = hitObject.tail.hitWindows as ManiaHitWindows

                    hitWindows.isConvert = isConvert
                    hitWindows.classicMod = true
                }
            }
        }
    }
}