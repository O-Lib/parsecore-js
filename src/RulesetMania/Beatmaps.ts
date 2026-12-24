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

import {LegacyHitObjectType} from "../Enums/LegacyHitObjectType";
import {PatternType} from "../Enums/PatternType";
import {isHasDuration} from "../Interfaces/HitObjects/HasDuration";
import {isHasLegacyHitObjectType} from "../Interfaces/HitObjects/HasLegacyHitObjectType";
import {isHasPath} from "../Interfaces/HitObjects/HasPath";
import {isHasPosition} from "../Interfaces/HitObjects/HasPosition";
import {isHasXPosition} from "../Interfaces/HitObjects/HasXPosition";
import {isApplicableToBeatmapConverter} from "../Interfaces/IApplicableToBeatmapConverter";
import {Beatmap} from "../Parse/Beatmap";
import {BeatmapConverter, type HitObjectCtor} from "../Ruleset/BeatmapConverter";
import type {Mod} from "../Ruleset/Mods/Mod";
import type {HitObject} from "../Ruleset/Objects/HitObject";
import {LegacyBeatmapConversionDifficultyInfo} from "../Ruleset/Score/Legacy";
import {sum} from "../Utils/Array";
import {toF32, toInt} from "../Utils/ConvertNumber";
import {LegacyRandom} from "../Utils/LegacyRandom";
import {LimitedCapacityQueue} from "../Utils/LimitedCapacityQueue";
import {clamp, roundHalfEven} from "../Utils/MathUtils";
import {Vector2} from "../Utils/Vector2";
import {Mania} from "./Mania";
import {HoldNote} from "./Objects/HoldNote";
import {ManiaHitObject} from "./Objects/ManiaHitObject";
import {Note} from "./Objects/Note";
import {
    HitCirclePatternGenerator,
    PassThroughPatternGenerator,
    SliderPatternGenerator,
    SpinnerPatternGenerator
} from "./Patterns/Legacy";
import {Pattern} from "./Patterns/Pattern";
import type {PatternGenerator} from "./Patterns/PatternGenerator";

/** Decoded or converted osu!mania beatmap containing stage column layouts and {@link ManiaHitObject} instances. */
export class ManiaBeatmap extends Beatmap<ManiaHitObject> {
    /** Playfield stages comprising this beatmap (one stage in standard play, two in dual-stage play). */
    public stages: StageDefinition[] = [];

    /**
     * Initializes an osu!mania beatmap with a primary stage definition.
     *
     * @param defaultStage - Initial stage added to {@link stages}.
     */
    constructor(defaultStage: StageDefinition) {
        super();
        this.stages.push(defaultStage);
    }

    /** Total column count summed across all {@link stages}. */
    public get totalColumns(): number {
        return sum(this.stages, s => s.columns);
    }

    /** Returns summary count lines for regular {@link Note} and {@link HoldNote} objects in this beatmap. */
    public override getStatistics(): string[] {
        const notes = this.hitObjects.filter(h => h instanceof Note).length;
        const holdNotes = this.hitObjects.filter(h => h instanceof HoldNote).length;

        return [`Notes: ${notes}`, `HoldNotes: ${holdNotes}`];
    }
}

/** Converts osu!standard, legacy, or native osu!mania beatmaps into {@link ManiaBeatmap} instances with column assignments and generated patterns. */
export class ManiaBeatmapConverter extends BeatmapConverter<ManiaHitObject> {
    private readonly max_notes_for_density = 7;
    private lastPattern: Pattern = new Pattern();
    private lastTime: number = 0;
    private lastPosition: Vector2 = Vector2.zero;
    private lastStair: PatternType = PatternType.Stair;
    private density: number = 2147483647;
    private previousNoteTime = new LimitedCapacityQueue(this.max_notes_for_density);

    /** Number of columns per stage targeted by conversion. */
    public targetColumns: number;
    /** Whether conversion outputs two stages of {@link targetColumns} columns each (dual-stage mode). */
    public dual: boolean = false;
    /** Deterministic legacy RNG seeded from the source beatmap's difficulty attributes for pattern generation. */
    public random: LegacyRandom;
    /** Whether the source beatmap was originally authored for osu!mania rather than converted from another ruleset. */
    public isForCurrentRuleset: boolean;

    /**
     * Initializes an osu!mania beatmap converter, seeding {@link random} and resolving the target column layout.
     * For native mania beatmaps exceeding {@link Mania.max_stage_keys} columns, halves {@link targetColumns} (truncated to 32-bit int) and enables {@link dual}.
     *
     * @param beatmap - Source beatmap to convert (may be omitted when computing column counts from `difficulty` alone).
     * @param difficulty - Precomputed legacy difficulty info; derived from `beatmap` when omitted.
     */
    constructor(
        beatmap?: Beatmap,
        difficulty?: LegacyBeatmapConversionDifficultyInfo,
    ) {
        beatmap = beatmap as Beatmap;
        super(beatmap);

        if (difficulty === undefined)
            difficulty = LegacyBeatmapConversionDifficultyInfo.fromBeatmap(beatmap);

        this.isForCurrentRuleset = difficulty.sourceRuleset.equals(new Mania().rulesetInfo);
        this.random = new LegacyRandom(
            toInt(toF32(roundHalfEven(toF32(difficulty.drainRate + difficulty.circleSize)))) * 20 +
            toInt(difficulty.overallDifficulty * 41.2) +
            toInt(toF32(roundHalfEven(difficulty.approachRate)))
        );
        this.targetColumns = this._getColumnCount(difficulty);

        if (this.isForCurrentRuleset && this.targetColumns > Mania.max_stage_keys) {
            this.targetColumns = toInt(this.targetColumns / 2);
            this.dual = true;
        }
    }

    /** Total columns across all output stages (`targetColumns * 2` when {@link dual} is enabled, otherwise {@link targetColumns}). */
    public get totalColumns(): number {
        return this.targetColumns * (this.dual ? 2 : 1);
    }

    /** Returns {@link ManiaHitObject} as the native hit object constructor. */
    public getHitObjectType(): HitObjectCtor<ManiaHitObject> {
        return ManiaHitObject;
    }

    /** Returns `true` when every hit object in {@link beatmap} exposes an X position ({@link HasXPosition}). */
    public override canConvert(): boolean {
        return this.beatmap.hitObjects.every(h => isHasXPosition(h));
    }

    /**
     * Resolves the resulting total column count for a beatmap's difficulty info after applying any converter-applicable mods.
     *
     * @param difficulty - Source beatmap conversion difficulty metadata.
     * @param mods - Optional mods (such as key count or dual-stage mods) to apply to a temporary converter.
     */
    public static getColumnCount(difficulty: LegacyBeatmapConversionDifficultyInfo, mods?: readonly Mod[]): number {
        const converter = new ManiaBeatmapConverter(undefined, difficulty);

        if (mods !== undefined) {
            for (const mod of mods.filter(m => isApplicableToBeatmapConverter(m)))
                mod.applyToBeatmapConverter(converter);
        }

        return converter.totalColumns;
    }

    /** Creates a {@link ManiaBeatmap} configured with one stage of {@link targetColumns} columns, plus a second identical stage when {@link dual} is `true`. */
    protected override createBeatmap(): Beatmap<ManiaHitObject> {
        const beatmap = new ManiaBeatmap(new StageDefinition(this.targetColumns));

        if (this.dual)
            beatmap.stages.push(new StageDefinition(this.targetColumns));

        return beatmap;
    }

    /**
     * Converts a single hit object into one or more {@link ManiaHitObject} instances by dispatching to the matching legacy pattern generator
     * and updating rolling note density, position, pattern, and stair state.
     *
     * @param hitObject - Source hit object to convert.
     * @param beatmap - Working beatmap clone providing timing and difficulty context.
     * @throws If `hitObject` resolves to an unsupported {@link LegacyHitObjectType}.
     */
    protected override convertHitObjects(hitObject: HitObject, beatmap: Beatmap): ManiaHitObject[] {
        let legacyType = LegacyHitObjectType.Circle;
        const objects: ManiaHitObject[] = [];

        if (hitObject instanceof ManiaHitObject) {
            objects.push(hitObject);
            return objects;
        } else if (isHasLegacyHitObjectType(hitObject))
            legacyType = hitObject.legacyType & LegacyHitObjectType.ObjectTypes;

        else if (isHasPath(hitObject))
            legacyType = LegacyHitObjectType.Slider;

        else if (isHasDuration(hitObject))
            legacyType = LegacyHitObjectType.Hold;

        const startTime = hitObject.startTime;
        const endTime = isHasDuration(hitObject) ? hitObject.endTime : startTime;
        const position = isHasPosition(hitObject) ? hitObject.position : Vector2.zero;

        let conversion: PatternGenerator;

        switch (legacyType) {
            case LegacyHitObjectType.Circle:
                if (this.isForCurrentRuleset) {
                    conversion = new PassThroughPatternGenerator(
                        this.random, hitObject, beatmap, this.lastPattern, this.totalColumns
                    );
                    this.recordNote(startTime, position);
                } else {
                    this.computeDensity(startTime);
                    conversion = new HitCirclePatternGenerator(
                        this.random, hitObject, beatmap, this.totalColumns, this.lastPattern,
                        this.lastTime, this.lastPosition, this.density, this.lastStair
                    );
                    this.recordNote(startTime, position);
                }

                break;

            case LegacyHitObjectType.Slider:
                if (this.isForCurrentRuleset) {
                    conversion = new PassThroughPatternGenerator(
                        this.random, hitObject, beatmap, this.lastPattern, this.totalColumns
                    );
                    this.recordNote(startTime, position);
                } else {
                    const generator = new SliderPatternGenerator(
                        this.random, hitObject, beatmap, this.lastPattern, this.totalColumns
                    );
                    conversion = generator;

                    for (let i = 0; i <= generator.spanCount; i++) {
                        const time = hitObject.startTime + generator.segmentDuration * i;

                        this.recordNote(time, position);
                        this.computeDensity(time);
                    }
                }

                break;

            case LegacyHitObjectType.Spinner:
                conversion = new SpinnerPatternGenerator(
                    this.random, hitObject, beatmap, this.lastPattern, this.totalColumns
                );
                this.recordNote(endTime, new Vector2(256, 192));
                this.computeDensity(endTime);
                break;

            case LegacyHitObjectType.Hold:
                conversion = new PassThroughPatternGenerator(
                    this.random, hitObject, beatmap, this.lastPattern, this.totalColumns
                );
                this.recordNote(endTime, position);
                this.computeDensity(endTime);
                break;

            default:
                throw new Error(`Invalid legacy type: ${LegacyHitObjectType[legacyType]}`);
        }

        for (const pattern of conversion.generate()) {
            if (conversion instanceof HitCirclePatternGenerator)
                this.lastStair = conversion.stairType;

            if (conversion instanceof HitCirclePatternGenerator || conversion instanceof SliderPatternGenerator)
                this.lastPattern = pattern;

            for (const hitObject of pattern.hitObjects)
                objects.push(hitObject);
        }

        return objects;
    }

    /**
     * Determines the base column count from beatmap difficulty settings.
     * Native mania beatmaps use rounded circle size (clamped to at least `1`); foreign converts infer `4`–`7` columns from slider/spinner ratio, CS, and OD.
     */
    private _getColumnCount(difficulty: LegacyBeatmapConversionDifficultyInfo): number {
        const roundedCircleSize = roundHalfEven(difficulty.circleSize);

        if (difficulty.sourceRuleset.shortName === "mania")
            return Math.max(1, toInt(roundedCircleSize));

        const roundedOverallDifficulty = roundHalfEven(difficulty.overallDifficulty);

        if (difficulty.totalObjectCount > 0 && difficulty.endTimeObjectCount >= 0) {
            const countSliderOrSpinner = difficulty.endTimeObjectCount;
            const percentSpecialObjects = countSliderOrSpinner / difficulty.totalObjectCount;

            if (percentSpecialObjects < 0.2)
                return 7;

            if (percentSpecialObjects < 0.3 || roundedCircleSize >= 5)
                return roundedOverallDifficulty > 5 ? 7 : 6;

            if (percentSpecialObjects > 0.6)
                return roundedOverallDifficulty > 4 ? 5 : 4;
        }

        return clamp(toInt(roundedOverallDifficulty) + 1, 4, 7);
    }

    private recordNote(time: number, position: Vector2): void {
        this.lastTime = time;
        this.lastPosition = position;
    }

    /** Updates the rolling average interval (in ms) across up to the last seven converted note timestamps. */
    private computeDensity(newNoteTime: number): void {
        this.previousNoteTime.enqueue(newNoteTime);

        if (this.previousNoteTime.length >= 2)
            this.density = (
                this.previousNoteTime.getIndex(-1) - this.previousNoteTime.getIndex(0)
            ) / this.previousNoteTime.length;
    }
}

/** Defines the column count of a single osu!mania playfield stage. */
export class StageDefinition {
    /**
     * Creates a stage definition with the specified column count.
     *
     * @param columns - Number of key columns in this stage; must be at least `1`.
     * @throws If `columns` is less than `1`.
     */
    constructor(
        public readonly columns: number
    ) {
        if (columns < 1)
            throw new Error(`The number of column must be greater than zero, columns: ${columns}`);
    }
}