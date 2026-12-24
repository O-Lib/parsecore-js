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

import type {Beatmap} from "../../Parse/Beatmap";
import type {Mod} from "../Mods/Mod";
import type {ScoreInfo} from "../Score/ScoreInfo";
import type {WorkingBeatmap} from "../WorkingBeatmap";
import type {DifficultyAttributes, PerformanceAttributes} from "./Attributes";
import type {DifficultyHitObject} from "./DifficultyHitObject";
import type {Skill} from "./Skills/Skill";

/** Base difficulty calculator that converts a beatmap, feeds its {@link DifficultyHitObject} sequence through ruleset {@link Skill} evaluators, and builds {@link DifficultyAttributes}. */
export abstract class DifficultyCalculator {
    private mods: Mod[] = [];

    /** Playable beatmap prepared for the active calculation run; cleared once {@link calculate} finishes. */
    protected beatmap!: Beatmap;

    /**
     * Initializes a difficulty calculator for a working beatmap and target ruleset.
     *
     * @param workingBeatmap - Source working beatmap to evaluate.
     * @param rulesetID - Legacy ID of the target ruleset used when preparing the playable beatmap.
     */
    protected constructor(
        protected readonly workingBeatmap: WorkingBeatmap,
        protected readonly rulesetID: number
    ) {
    }

    /**
     * Evaluates beatmap difficulty with the given mods applied.
     * Clones the supplied mods and clears temporary calculation state before returning.
     *
     * @param mods - Mods to apply for this calculation.
     */
    public calculate(mods: Mod[] = []): DifficultyAttributes {
        this.preProcess(mods, this.rulesetID);

        try {
            const skills = this.createSkills(this.beatmap, this.mods);

            if (this.beatmap.hitObjects.length === 0)
                return this.createDifficultyAttributes(this.beatmap, this.mods, skills);

            const hitObjects = this.sortObjects(this.createDifficultyHitObjects(this.beatmap, this.mods));

            for (const hitObject of hitObjects) {
                for (const skill of skills)
                    skill.process(hitObject);
            }

            return this.createDifficultyAttributes(this.beatmap, this.mods, skills);
        } finally {
            this.beatmap = undefined!;
            this.mods = [];
        }
    }

    /**
     * Creates the ruleset-specific {@link Skill} evaluators to run over the beatmap's difficulty objects.
     *
     * @param beatmap - Playable beatmap being evaluated.
     * @param mods - Cloned mods active for this run.
     */
    protected abstract createSkills(beatmap: Beatmap, mods: Mod[]): Skill[]

    /**
     * Aggregates processed skill results into a ruleset-specific {@link DifficultyAttributes} instance.
     *
     * @param beatmap - Playable beatmap being evaluated.
     * @param mods - Cloned mods active for this run.
     * @param skills - Skills created by {@link createSkills} after processing all difficulty objects.
     */
    protected abstract createDifficultyAttributes(beatmap: Beatmap, mods: Mod[], skills: Skill[]): DifficultyAttributes

    /**
     * Builds the sequence of {@link DifficultyHitObject} wrappers from the playable beatmap's hit objects.
     *
     * @param beatmap - Playable beatmap being evaluated.
     * @param mods - Cloned mods active for this run.
     */
    protected abstract createDifficultyHitObjects(beatmap: Beatmap, mods: Mod[]): DifficultyHitObject[]

    /**
     * Sorts difficulty hit objects in place before skill processing.
     * Defaults to ascending order by the underlying hit object's `startTime`.
     *
     * @param objects - Difficulty hit objects to sort.
     */
    protected sortObjects(objects: DifficultyHitObject[]): DifficultyHitObject[] {
        return objects.sort(
            (a, b) => a.baseObject.startTime - b.baseObject.startTime
        );
    }

    /** Clones incoming mods and prepares the playable beatmap for the calculation pass. */
    private preProcess(mods: Mod[], rulesetID?: number): void {
        this.mods = mods.map(m => m.clone());
        this.beatmap = this.workingBeatmap.getPlayableBeatmap(this.mods, rulesetID);
    }
}

/** Base calculator that computes performance points (pp) from a {@link ScoreInfo} and precomputed {@link DifficultyAttributes}. */
export abstract class PerformanceCalculator {
    /**
     * Calculates performance attributes for a score against precomputed beatmap difficulty attributes.
     *
     * @param score - Score statistics, mods, and accuracy to evaluate.
     * @param attributes - Difficulty attributes computed for the same beatmap and mod combination.
     */
    public calculate(score: ScoreInfo, attributes: DifficultyAttributes): PerformanceAttributes {
        return this.createPerformanceAttributes(score, attributes);
    }

    /**
     * Implements the ruleset-specific pp formula for {@link calculate}.
     *
     * @param score - Score to evaluate.
     * @param attributes - Difficulty attributes for the beatmap and mods.
     */
    protected abstract createPerformanceAttributes(
        score: ScoreInfo, attributes: DifficultyAttributes
    ): PerformanceAttributes
}