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

import {isApplicableToBeatmap} from "../Interfaces/IApplicableToBeatmap";
import {isApplicableToBeatmapConverter} from "../Interfaces/IApplicableToBeatmapConverter";
import {isApplicableToBeatmapProcessor} from "../Interfaces/IApplicableToBeatmapProcessor";
import {isApplicableToDifficulty} from "../Interfaces/IApplicableToDifficulty";
import {isApplicableToHitObject} from "../Interfaces/IApplicableToHitObject";
import type {IBeatmapConverter} from "../Interfaces/IBeatmapConverter";
import type {Beatmap} from "../Parse/Beatmap";
import type {Mod} from "./Mods/Mod";
import type {Ruleset} from "./Ruleset";
import {RulesetInfo} from "./RulesetInfo";

/** Wraps a decoded source {@link Beatmap} and builds playable, mod-applied beatmaps for any registered ruleset. */
export class WorkingBeatmap {
    /**
     * Creates a working beatmap wrapper around a decoded beatmap.
     *
     * @param beatmap - Unconverted source beatmap.
     */
    constructor(
        public readonly beatmap: Beatmap
    ) {
    }

    /**
     * Converts {@link beatmap} into a playable beatmap with all applicable mods, defaults,
     * and ruleset processing passes applied in order (converter, difficulty, processor pre-process,
     * hit object defaults, hit object mods, processor post-process, and beatmap mods).
     *
     * @param mods - Mods to apply during conversion and processing.
     * @param convertToID - Optional target legacy ruleset ID to convert into instead of the beatmap's native ruleset.
     * @throws If `convertToID` does not match a registered ruleset or the beatmap cannot be converted.
     */
    public getPlayableBeatmap(mods: Mod[] = [], convertToID?: number): Beatmap {
        const sourceRuleset = this.beatmap.beatmapInfo.ruleset;
        let rulesetInfo: RulesetInfo = sourceRuleset;

        if (convertToID !== undefined && convertToID !== sourceRuleset.ID) {
            const targetRulesetInfo = RulesetInfo.getRulesetInfo(convertToID);

            if (targetRulesetInfo === undefined)
                throw new Error(`Unknown ruleset ID: ${convertToID}`);

            rulesetInfo = targetRulesetInfo;
        }

        const ruleset = rulesetInfo.createRuleset();
        const converter = this.createBeatmapConverter(this.beatmap, ruleset);

        if (this.beatmap.hitObjects.length > 0 && !converter.canConvert())
            throw new Error(`The Beatmap can not be converted, converter: ${converter}`);

        for (const mod of mods.filter(m => isApplicableToBeatmapConverter(m)))
            mod.applyToBeatmapConverter(converter);

        const converted = converter.convert();

        if (mods.some(m => isApplicableToDifficulty(m))) {
            for (const mod of mods.filter(m => isApplicableToDifficulty(m)))
                mod.applyToDifficulty(converted.difficulty);
        }

        const processor = ruleset.createBeatmapProcessor(converted);

        if (processor !== undefined) {
            for (const mod of mods.filter(m => isApplicableToBeatmapProcessor(m)))
                mod.applyToBeatmapProcessor(processor);

            processor.preProcess();
        }

        for (const hitObject of converted.hitObjects)
            hitObject.applyDefaults(converted.controlPoints, converted.difficulty);

        for (const mod of mods.filter(m => isApplicableToHitObject(m))) {
            for (const hitObject of converted.hitObjects)
                mod.applyToHitObject(hitObject);
        }

        processor?.postProcess();

        for (const mod of mods.filter(m => isApplicableToBeatmap(m)))
            mod.applyToBeatmap(converted);

        return converted;
    }

    /**
     * Creates the converter used by {@link getPlayableBeatmap}. Override to customize beatmap conversion.
     *
     * @param beatmap - Source beatmap to convert.
     * @param ruleset - Target ruleset providing the converter.
     */
    protected createBeatmapConverter(beatmap: Beatmap, ruleset: Ruleset): IBeatmapConverter {
        return ruleset.createBeatmapConverter(beatmap);
    }
}