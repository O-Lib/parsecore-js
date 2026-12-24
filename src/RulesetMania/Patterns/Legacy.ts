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

import {LegacyHitObjectType} from "../../Enums/LegacyHitObjectType";
import {PatternType} from "../../Enums/PatternType";
import {isHasDuration} from "../../Interfaces/HitObjects/HasDuration";
import {isHasLegacyHitObjectType} from "../../Interfaces/HitObjects/HasLegacyHitObjectType";
import {isHasPath} from "../../Interfaces/HitObjects/HasPath";
import {isHasPathWithRepeats} from "../../Interfaces/HitObjects/HasPathWithRepeats";
import {isHasPosition} from "../../Interfaces/HitObjects/HasPosition";
import {isHasRepeats, spanCount} from "../../Interfaces/HitObjects/HasRepeats";
import {isHasSliderVelocity} from "../../Interfaces/HitObjects/HasSliderVelocity";
import {isHasXPosition} from "../../Interfaces/HitObjects/HasXPosition";
import {HitSampleInfo} from "../../Parse/Audio";
import type {Beatmap} from "../../Parse/Beatmap";
import type {HitObject} from "../../Ruleset/Objects/HitObject";
import {toF32, toInt} from "../../Utils/ConvertNumber";
import {hasFlag} from "../../Utils/Enum";
import type {LegacyRandom} from "../../Utils/LegacyRandom";
import {clamp, roundHalfEven} from "../../Utils/MathUtils";
import {RulesetExtensions} from "../../Utils/RulesetExtensions";
import {Vector2} from "../../Utils/Vector2";
import {HoldNote} from "../Objects/HoldNote";
import type {ManiaHitObject} from "../Objects/ManiaHitObject";
import {Note} from "../Objects/Note";
import {Pattern} from "./Pattern";
import {PatternGenerator} from "./PatternGenerator";

/** Base class for legacy osu!mania pattern generators using {@link LegacyRandom} for deterministic osu!stable-compatible beatmap conversion. */
export abstract class LegacyPatternGenerator extends PatternGenerator {
    private _conversionDifficulty?: number;

    /** Starting column index for randomized placement (`1` in 8K mode to reserve column `0` as the special column, `0` otherwise). */
    protected readonly randomStart: number;

    /**
     * Initializes a legacy pattern generator and configures {@link randomStart} based on {@link totalColumns}.
     *
     * @param random - Deterministic {@link LegacyRandom} stream shared across the converter; draw order must remain exact to match osu!stable output.
     * @param hitObject - Source hit object being converted.
     * @param beatmap - Beatmap providing difficulty, timing, and break information.
     * @param previousPattern - Previous generated pattern used for anti-stacking and directional rules.
     * @param totalColumns - Total number of key columns in the target mania beatmap.
     */
    protected constructor(
        protected random: LegacyRandom,
        hitObject: HitObject,
        beatmap: Beatmap,
        previousPattern: Pattern,
        totalColumns: number
    ) {
        super(hitObject, beatmap, totalColumns, previousPattern);
        this.randomStart = this.totalColumns === 8 ? 1 : 0;
    }

    /** Cached legacy conversion difficulty rating (capped at `12`) derived from HP drain, clamped AR (`4`–`7`), object count, and integer drain time in seconds. */
    protected get conversionDifficulty(): number {
        if (this._conversionDifficulty !== undefined)
            return this._conversionDifficulty;

        const lastObject = this.beatmap.hitObjects.at(-1);
        const firstObject = this.beatmap.hitObjects.at(0);

        let drainTime = toInt(
            ((lastObject?.startTime ?? 0) - (firstObject?.startTime ?? 0) - this.beatmap.totalBreakTime) / 1000
        );
        if (drainTime === 0)
            drainTime = 10000;

        const difficulty = this.beatmap.difficulty;
        this._conversionDifficulty = (
            toF32(difficulty.drainRate + clamp(difficulty.approachRate, 4, 7))
            / 1.5 + this.beatmap.hitObjects.length / drainTime * 9
        ) / 38 * 5 / 1.15;

        this._conversionDifficulty = Math.min(this._conversionDifficulty, 12);

        return this._conversionDifficulty;
    }

    /**
     * Maps an osu! playfield X coordinate (`0`–`512`, narrowed to `float32`) to a zero-based column index.
     * When `allowSpecial` is `true` in 8K mode, maps across columns `1`–`7` to reserve column `0` for special notes.
     *
     * @param position - Playfield X coordinate in osu!pixels.
     * @param allowSpecial - Whether to exclude the 8K special column (`0`) from the mapping.
     */
    protected getColumn(position: number, allowSpecial = false): number {
        position = toF32(position);
        let localXDivisor = toF32(512 / this.totalColumns);

        if (allowSpecial && this.totalColumns === 8) {
            localXDivisor = toF32(512 / 7);
            return clamp(toInt(toF32(Math.floor(toF32(position / localXDivisor)))), 0, 6) + 1;
        }

        return clamp(toInt(toF32(Math.floor(toF32(position / localXDivisor)))), 0, this.totalColumns - 1);
    }

    /**
     * Draws a single value from {@link random} to pick a chord size between `1` and `6` notes using cumulative upper-tail probability thresholds.
     *
     * @param p2 - Probability threshold for generating at least 2 notes (must be in `[0, 1]`).
     * @param p3 - Probability threshold for generating at least 3 notes (must be in `[0, 1]`).
     * @param p4 - Probability threshold for generating at least 4 notes (must be in `[0, 1]`).
     * @param p5 - Probability threshold for generating at least 5 notes (must be in `[0, 1]`).
     * @param p6 - Probability threshold for generating 6 notes (must be in `[0, 1]`).
     * @throws {@link RangeError} If any probability parameter falls outside `[0, 1]`.
     */
    protected getRandomNoteCount(p2: number, p3: number, p4 = 0, p5 = 0, p6 = 0): number {
        if (p2 < 0 || p2 > 1)
            throw new RangeError(`The position 2 must be between 0 and 1: ${p2}`);
        if (p3 < 0 || p3 > 1)
            throw new RangeError(`The position 3 must be between 0 and 1: ${p3}`);
        if (p4 < 0 || p4 > 1)
            throw new RangeError(`The position 4 must be between 0 and 1: ${p4}`);
        if (p5 < 0 || p5 > 1)
            throw new RangeError(`The position 5 must be between 0 and 1: ${p5}`);
        if (p6 < 0 || p6 > 1)
            throw new RangeError(`The position 6 must be between 0 and 1: ${p6}`);

        const value = this.random.nextNumber();
        if (value >= 1 - p6)
            return 6;
        if (value >= 1 - p5)
            return 5;
        if (value >= 1 - p4)
            return 4;
        if (value >= 1 - p3)
            return 3;

        return value >= 1 - p2 ? 2 : 1;
    }

    /**
     * Returns `initialColumn` if it satisfies `validation` and is unoccupied in all `patterns`; otherwise repeatedly advances via `nextColumn` (defaulting to {@link getRandomColumn}) until a valid column is found.
     *
     * @param initialColumn - Candidate column tested before stepping or drawing from {@link random}.
     * @param options - Search bounds (`lowerBound`, `upperBound`), stepping function (`nextColumn`), and optional column predicate (`validation`).
     * @param patterns - Patterns whose occupied columns must be avoided.
     * @throws If no column within `[lowerBound, upperBound)` satisfies `validation` and the pattern occupancy checks.
     */
    protected findAvailableColumn(
        initialColumn: number,
        {
            lowerBound,
            upperBound,
            nextColumn,
            validation
        }: {
            lowerBound?: number,
            upperBound?: number,
            nextColumn?: (column: number) => number,
            validation?: (column: number) => boolean,
        } = {},
        ...patterns: Pattern[]
    ): number {
        lowerBound ??= this.randomStart;
        upperBound ??= this.totalColumns;
        nextColumn ??= (_) => this.getRandomColumn(lowerBound, upperBound);

        const isValid = (column: number) => {
            if (validation !== undefined && !validation(column))
                return false;

            for (const pattern of patterns) {
                if (pattern.columnHasObject(column))
                    return false;
            }

            return true;
        };

        if (isValid(initialColumn))
            return initialColumn;

        let hasValidColumn = false;

        for (let i = lowerBound; i < upperBound; i++) {
            hasValidColumn = isValid(i);
            if (hasValidColumn)
                break;
        }

        if (!hasValidColumn)
            throw new Error("There were not enough columns to complete conversion.");

        do {
            initialColumn = nextColumn(initialColumn);
        }
        while (!isValid(initialColumn));

        return initialColumn;
    }

    /**
     * Draws a random column index in `[lowerBound, upperBound)` from {@link random}.
     *
     * @param lowerBound - Inclusive lower column bound (defaults to {@link randomStart}).
     * @param upperBound - Exclusive upper column bound (defaults to {@link totalColumns}).
     */
    protected getRandomColumn(lowerBound?: number, upperBound?: number): number {
        lowerBound = lowerBound ?? this.randomStart;
        upperBound = upperBound ?? this.totalColumns;
        return this.random.next(lowerBound, upperBound);
    }
}

/** Converts a non-mania hit circle into a single-row osu!mania {@link Pattern} based on spacing, density, kiai state, and hit samples. */
export class HitCirclePatternGenerator extends LegacyPatternGenerator {
    /** Bitmask of {@link PatternType} flags governing how this hit circle is converted (stacking, stairs, mirroring, or probability tier). */
    public readonly convertType: PatternType = PatternType.None;

    /**
     * Initializes a hit circle pattern generator and derives {@link convertType} flags from time/position separation, note density, kiai mode, and hit samples.
     *
     * @param random - Shared {@link LegacyRandom} stream.
     * @param hitObject - Source hit circle to convert.
     * @param beatmap - Source beatmap providing timing and effect control points.
     * @param totalColumns - Total column count of the target mania beatmap.
     * @param previousPattern - Preceding generated pattern.
     * @param previousTime - Timestamp of the previous converted note, in milliseconds.
     * @param previousPosition - Playfield position of the previous converted note.
     * @param density - Rolling average interval between recent notes, in milliseconds.
     * @param stairType - Active stair direction ({@link PatternType.Stair} or {@link PatternType.ReverseStair}); updated in place by {@link generate} upon hitting a column boundary.
     */
    constructor(
        random: LegacyRandom,
        hitObject: HitObject,
        beatmap: Beatmap,
        totalColumns: number,
        previousPattern: Pattern,
        previousTime: number,
        previousPosition: Vector2,
        density: number,
        public stairType: PatternType
    ) {
        super(random, hitObject, beatmap, previousPattern, totalColumns);

        const timingPoint = beatmap.controlPoints.timingPointAt(hitObject.startTime);
        const effectPoint = beatmap.controlPoints.effectPointAt(hitObject.startTime);

        const position = isHasPosition(hitObject) ? hitObject.position : Vector2.zero;
        const positionSeparation = position.subtract(previousPosition).length;
        const timeSeparation = hitObject.startTime - previousTime;

        if (timeSeparation <= 80)
            this.convertType |= PatternType.ForceNotStack | PatternType.KeepSingle;

        else if (timeSeparation <= 95)
            this.convertType |= PatternType.ForceNotStack | PatternType.KeepSingle | stairType;

        else if (timeSeparation <= 105)
            this.convertType |= PatternType.ForceNotStack | PatternType.LowProbability;

        else if (timeSeparation <= 125)
            this.convertType |= PatternType.ForceNotStack;

        else if (timeSeparation <= 135 && positionSeparation < 20)
            this.convertType |= PatternType.Cycle | PatternType.KeepSingle;

        else if (timeSeparation <= 150 && positionSeparation < 20)
            this.convertType |= PatternType.ForceStack | PatternType.LowProbability;

        else if (positionSeparation < 20 && density >= timingPoint.beatLength / 2.5)
            this.convertType |= PatternType.Reverse | PatternType.LowProbability;

        else if (density < timingPoint.beatLength / 2.5 || effectPoint.kiaiMode) {
        } else
            this.convertType |= PatternType.LowProbability;

        if (!hasFlag(this.convertType, PatternType.KeepSingle)) {
            if (hitObject.samples.some(s => s.name === HitSampleInfo.hit_finish) && totalColumns !== 8)
                this.convertType |= PatternType.Mirror;
            else if (hitObject.samples.some(s => s.name === HitSampleInfo.hit_clap))
                this.convertType |= PatternType.Gathered;
        }
    }

    /** Generates the converted hit circle pattern and flips {@link stairType} if a stair note reaches an outer column boundary. */
    public override generate(): Pattern[] {
        const pattern = this.generateCore();

        for (const hitObject of pattern.hitObjects) {
            if (hasFlag(this.convertType, PatternType.Stair) && hitObject.column === this.totalColumns - 1)
                this.stairType = PatternType.ReverseStair;
            if (hasFlag(this.convertType, PatternType.ReverseStair) && hitObject.column === this.randomStart)
                this.stairType = PatternType.Stair;
        }

        return [pattern];
    }

    private get hasSpecialColumn(): boolean {
        return this.hitObject.samples.some(s => s.name === HitSampleInfo.hit_clap)
            && this.hitObject.samples.some(s => s.name === HitSampleInfo.hit_finish);
    }

    /** Dispatches across single-column, reverse, cycle, force-stack, stair, keep-single, mirrored, and difficulty-tiered random chord generation modes. */
    private generateCore(): Pattern {
        const pattern = new Pattern();

        if (this.totalColumns === 1) {
            this.addToPattern(pattern, 0);
            return pattern;
        }

        const lastColumn = this.previousPattern.hitObjects.at(0)?.column ?? 0;

        if (hasFlag(this.convertType, PatternType.Reverse) && this.previousPattern.hitObjects.length > 0) {
            for (let i = this.randomStart; i < this.totalColumns; i++) {
                if (this.previousPattern.columnHasObject(i))
                    this.addToPattern(pattern, this.randomStart + this.totalColumns - i - 1);
            }

            return pattern;
        }

        if (
            hasFlag(this.convertType, PatternType.Cycle)
            && this.previousPattern.hitObjects.length === 1
            && (this.totalColumns !== 8 || lastColumn !== 0)
            && (this.totalColumns % 2 === 0 || lastColumn !== toInt(this.totalColumns / 2))
        ) {
            const column = this.randomStart + this.totalColumns - lastColumn - 1;
            this.addToPattern(pattern, column);

            return pattern;
        }

        if (hasFlag(this.convertType, PatternType.ForceStack) && this.previousPattern.hitObjects.length > 0) {
            for (let i = this.randomStart; i < this.totalColumns; i++) {
                if (this.previousPattern.columnHasObject(i))
                    this.addToPattern(pattern, i);
            }

            return pattern;
        }

        if (this.previousPattern.hitObjects.length === 1) {
            if (hasFlag(this.convertType, PatternType.Stair)) {
                let targetColumn = lastColumn + 1;
                if (targetColumn === this.totalColumns)
                    targetColumn = this.randomStart;

                this.addToPattern(pattern, targetColumn);
                return pattern;
            }

            if (hasFlag(this.convertType, PatternType.ReverseStair)) {
                let targetColumn = lastColumn - 1;
                if (targetColumn === this.randomStart - 1)
                    targetColumn = this.totalColumns - 1;

                this.addToPattern(pattern, targetColumn);
                return pattern;
            }
        }

        if (hasFlag(this.convertType, PatternType.KeepSingle))
            return this.generateRandomNotes(1);

        if (hasFlag(this.convertType, PatternType.Mirror)) {
            if (this.conversionDifficulty > 6.5)
                return this.generateRandomPatternWithMirrored(0.12, 0.38, 0.12);
            if (this.conversionDifficulty > 4)
                return this.generateRandomPatternWithMirrored(0.12, 0.17, 0);

            return this.generateRandomPatternWithMirrored(0.12, 0, 0);
        }

        if (this.conversionDifficulty > 6.5) {
            if (hasFlag(this.convertType, PatternType.LowProbability))
                return this.generateRandomPattern(0.78, 0.42, 0, 0);

            return this.generateRandomPattern(1, 0.62, 0, 0);
        }

        if (this.conversionDifficulty > 4) {
            if (hasFlag(this.convertType, PatternType.LowProbability))
                return this.generateRandomPattern(0.35, 0.08, 0, 0);

            return this.generateRandomPattern(0.52, 0.15, 0, 0);
        }

        if (this.conversionDifficulty > 2) {
            if (hasFlag(this.convertType, PatternType.LowProbability))
                return this.generateRandomPattern(0.18, 0, 0, 0);

            return this.generateRandomPattern(0.45, 0, 0, 0);
        }

        return this.generateRandomPattern(0, 0, 0, 0);
    }

    private addToPattern(pattern: Pattern, column: number): void {
        const note = new Note();
        note.startTime = this.hitObject.startTime;
        note.samples = this.hitObject.samples;
        note.column = column;

        pattern.add(note);
    }

    /** Places up to `noteCount` notes starting from the circle's X-mapped column, avoiding {@link previousPattern} columns when {@link PatternType.ForceNotStack} is active. */
    private generateRandomNotes(noteCount: number): Pattern {
        const pattern = new Pattern();
        const allowStacking = !hasFlag(this.convertType, PatternType.ForceNotStack);

        if (!allowStacking)
            noteCount = Math.min(
                noteCount, this.totalColumns - this.randomStart - this.previousPattern.columnWithObjects
            );

        const xPosition = isHasXPosition(this.hitObject) ? this.hitObject.x : 0;
        let nextColumn = this.getColumn(xPosition, true);

        for (let i = 0; i < noteCount; i++) {
            nextColumn = allowStacking
                ? this.findAvailableColumn(nextColumn, {nextColumn: c => this.getNextColumn(c)}, pattern)
                : this.findAvailableColumn(
                    nextColumn, {nextColumn: c => this.getNextColumn(c)}, pattern, this.previousPattern
                );

            this.addToPattern(pattern, nextColumn);
        }

        return pattern;
    }

    /** Steps to the next column sequentially (wrapping at {@link totalColumns}) when {@link PatternType.Gathered} is set, or draws a random column otherwise. */
    private getNextColumn(last: number): number {
        if (hasFlag(this.convertType, PatternType.Gathered)) {
            last++;

            if (last === this.totalColumns)
                last = this.randomStart;
        } else
            last = this.getRandomColumn();

        return last;
    }

    /** Generates horizontally mirrored note pairs across the playfield (with optional center and 8K special notes), falling back to {@link generateRandomPattern} when stacking is disallowed. */
    private generateRandomPatternWithMirrored(centreProbability: number, p2: number, p3: number): Pattern {
        if (hasFlag(this.convertType, PatternType.ForceNotStack))
            return this.generateRandomPattern(toF32(1 / 2) + p2 / 2, p2, (p2 + p3) / 2, p3);

        const pattern = new Pattern();
        const {noteCount, addToCentre} = this.getRandomNoteCountMirrored(centreProbability, p2, p3);
        const columnLimit = toInt((this.totalColumns % 2 === 0 ? this.totalColumns : this.totalColumns - 1) / 2);

        let nextColumn = this.getRandomColumn(undefined, columnLimit);
        for (let i = 0; i < noteCount; i++) {
            nextColumn = this.findAvailableColumn(nextColumn, {upperBound: columnLimit}, pattern);

            this.addToPattern(pattern, nextColumn);
            this.addToPattern(pattern, this.randomStart + this.totalColumns - nextColumn - 1);
        }

        if (addToCentre)
            this.addToPattern(pattern, toInt(this.totalColumns / 2));

        if (this.randomStart > 0 && this.hasSpecialColumn)
            this.addToPattern(pattern, 0);

        return pattern;
    }

    /**
     * Scales mirrored chord probabilities by {@link totalColumns} and draws the center-note roll before the pair count
     * to preserve osu!stable's {@link LegacyRandom} sequence.
     */
    private getRandomNoteCountMirrored(
        centreProbability: number, p2: number, p3: number
    ): { noteCount: number, addToCentre: boolean } {
        switch (this.totalColumns) {
            case 2:
                centreProbability = 0;
                p2 = 0;
                p3 = 0;
                break;

            case 3:
                centreProbability = Math.min(centreProbability, 0.03);
                p2 = 0;
                p3 = 0;
                break;

            case 4:
                centreProbability = 0;
                p2 = 1 - Math.max((1 - p2) * 2, 0.8);
                p3 = 0;
                break;

            case 5:
                centreProbability = Math.min(centreProbability, 0.03);
                p3 = 0;
                break;

            case 6:
                centreProbability = 0;
                p2 = 1 - Math.max((1 - p2) * 2, 0.5);
                p3 = 1 - Math.max((1 - p3) * 2, 0.85);
                break;
        }

        p2 = clamp(p2, 0, 1);
        p3 = clamp(p3, 0, 1);

        const centreValue = this.random.nextNumber();
        const noteCount = this.getRandomNoteCount(p2, p3);

        return {
            noteCount,
            addToCentre: this.totalColumns % 2 !== 0 && noteCount !== 3 && centreValue > 1 - centreProbability
        };
    }

    /** Generates a randomized chord using column-adjusted probabilities and appends an 8K special column note when clap and finish samples are both present. */
    private generateRandomPattern(p2: number, p3: number, p4: number, p5: number): Pattern {
        const pattern = new Pattern();
        pattern.add(this.generateRandomNotes(this._getRandomNoteCount(p2, p3, p4, p5)));

        if (this.randomStart > 0 && this.hasSpecialColumn)
            this.addToPattern(pattern, 0);

        return pattern;
    }

    /** Caps chord-size probabilities for low key counts (`2K`–`5K`), forces at least two notes on clap samples, and draws the final note count. */
    private _getRandomNoteCount(p2: number, p3: number, p4: number, p5: number): number {
        switch (this.totalColumns) {
            case 2:
                p2 = 0;
                p3 = 0;
                p4 = 0;
                p5 = 0;
                break;

            case 3:
                p2 = Math.min(p2, 0.1);
                p3 = 0;
                p4 = 0;
                p5 = 0;
                break;

            case 4:
                p2 = Math.min(p2, 0.23);
                p3 = Math.min(p3, 0.04);
                p4 = 0;
                p5 = 0;
                break;

            case 5:
                p3 = Math.min(p3, 0.15);
                p4 = Math.min(p4, 0.03);
                p5 = 0;
                break;
        }

        if (this.hitObject.samples.some(s => s.name === HitSampleInfo.hit_clap))
            p2 = 1;

        return this.getRandomNoteCount(p2, p3, p4, p5);
    }
}

/** Converts a non-mania slider into one or two osu!mania {@link Pattern} instances (single hold notes, note streams, stairs, tiled holds, or hold-plus-tap combinations). */
export class SliderPatternGenerator extends LegacyPatternGenerator {
    private convertType: PatternType = PatternType.None;

    /** Slider start time rounded to the nearest integer millisecond using round-half-to-even. */
    public readonly startTime: number;
    /** Slider end time computed from expected path distance, precision-adjusted beat length, span count, and slider multiplier, floored to a 32-bit integer millisecond. */
    public readonly endTime: number;
    /** Integer duration of a single slider span (`toInt((endTime - startTime) / spanCount)`), in milliseconds. */
    public readonly segmentDuration: number;
    /** Total number of slider spans (`repeatCount + 1`, or `1` if the source object has no repeats). */
    public readonly spanCount: number;

    /**
     * Initializes a slider pattern generator, computing {@link startTime}, {@link endTime}, {@link spanCount}, and {@link segmentDuration}.
     *
     * @param random - Shared {@link LegacyRandom} stream.
     * @param hitObject - Source slider hit object (must implement {@link HasPath}).
     * @param beatmap - Source beatmap providing timing points and slider multiplier.
     * @param previousPattern - Preceding generated pattern.
     * @param totalColumns - Total column count of the target mania beatmap.
     * @throws If `hitObject` does not expose slider path information.
     */
    constructor(
        random: LegacyRandom, hitObject: HitObject, beatmap: Beatmap, previousPattern: Pattern, totalColumns: number
    ) {
        super(random, hitObject, beatmap, previousPattern, totalColumns);

        if (!this.beatmap.controlPoints.effectPointAt(hitObject.startTime).kiaiMode)
            this.convertType = PatternType.LowProbability;

        const hitObjectPath = isHasPath(this.hitObject) ? this.hitObject : undefined;
        const hitObjectRepeats = isHasRepeats(this.hitObject) ? this.hitObject : undefined;

        if (hitObjectPath === undefined)
            throw new Error("The HitObject with path information should not be undefined");

        const timingPoint = this.beatmap.controlPoints.timingPointAt(this.hitObject.startTime);

        let beatLength = timingPoint.beatLength;
        if (isHasSliderVelocity(this.hitObject))
            beatLength = RulesetExtensions.getPrecisionAdjustedBeatLength(this.hitObject, timingPoint, "mania");

        this.spanCount = hitObjectRepeats !== undefined ? spanCount(hitObjectRepeats) : 1;
        this.startTime = toInt(roundHalfEven(this.hitObject.startTime));

        const distance = hitObjectPath.path.expectedDistance ?? 0;

        this.endTime = toInt(
            Math.floor(
                this.startTime + distance
                * beatLength * this.spanCount * 0.01
                / beatmap.difficulty.sliderMultiplier
            )
        );
        this.segmentDuration = toInt((this.endTime - this.startTime) / this.spanCount);
    }

    /**
     * Selects a slider conversion pattern from span count, segment duration, and {@link conversionDifficulty}.
     * When multiple objects are produced, splits objects ending earlier than {@link endTime} into an intermediate pattern ahead of the end-time pattern so subsequent conversion checks see only the final row.
     */
    public override generate(): Pattern[] {
        const generate = (): Pattern => {
            if (this.totalColumns === 1) {
                const pattern = new Pattern();

                this.addToPattern(pattern, 0, this.startTime, this.endTime);
                return pattern;
            }

            if (this.spanCount > 1) {
                if (this.segmentDuration <= 90)
                    return this.generateRandomHoldNotes(this.startTime, 1);

                if (this.segmentDuration <= 120) {
                    this.convertType |= PatternType.ForceNotStack;
                    return this.generateRandomNotes(this.startTime, this.spanCount + 1);
                }

                if (this.segmentDuration <= 160)
                    return this.generateStair(this.startTime);

                if (this.segmentDuration <= 200 && this.conversionDifficulty > 3)
                    return this.generateRandomMultipleNotes(this.startTime);

                if (this.endTime - this.startTime >= 4000)
                    return this.generateNRandomNotes(this.startTime, 0.23, 0, 0);

                if (this.segmentDuration > 400 && this.spanCount < this.totalColumns - 1 - this.randomStart)
                    return this.generateTiledHoldNotes(this.startTime);

                return this.generateHoldAndNormalNotes(this.startTime);
            }

            if (this.segmentDuration <= 110) {
                if (this.previousPattern.columnWithObjects < this.totalColumns)
                    this.convertType |= PatternType.ForceNotStack;
                else
                    this.convertType &= ~PatternType.ForceNotStack;

                return this.generateRandomNotes(this.startTime, this.segmentDuration < 80 ? 1 : 2);
            }

            if (this.conversionDifficulty > 6.5) {
                if (hasFlag(this.convertType, PatternType.LowProbability))
                    return this.generateNRandomNotes(this.startTime, 0.78, 0.3, 0);

                return this.generateNRandomNotes(this.startTime, 0.85, 0.36, 0.03);
            }

            if (this.conversionDifficulty > 4) {
                if (hasFlag(this.convertType, PatternType.LowProbability))
                    return this.generateNRandomNotes(this.startTime, 0.43, 0.08, 0);

                return this.generateNRandomNotes(this.startTime, 0.56, 0.18, 0);
            }

            if (this.conversionDifficulty > 2.5) {
                if (hasFlag(this.convertType, PatternType.LowProbability))
                    return this.generateNRandomNotes(this.startTime, 0.3, 0, 0);

                return this.generateNRandomNotes(this.startTime, 0.37, 0.08, 0);
            }

            if (hasFlag(this.convertType, PatternType.LowProbability))
                return this.generateNRandomNotes(this.startTime, 0.17, 0, 0);

            return this.generateNRandomNotes(this.startTime, 0.27, 0, 0);
        };

        const pattern = generate();
        if (pattern.hitObjects.length === 1)
            return [pattern];

        const intermediatePattern = new Pattern();
        const endTimePattern = new Pattern();

        for (const hitObject of pattern.hitObjects) {
            if (this.endTime !== toInt(roundHalfEven(hitObject.getEndTime())))
                intermediatePattern.add(hitObject);
            else
                endTimePattern.add(hitObject);
        }

        return [intermediatePattern, endTimePattern];
    }

    /** Appends a {@link Note} when `startTime === endTime`, or a {@link HoldNote} with sliding samples and sliced node samples otherwise. */
    private addToPattern(pattern: Pattern, column: number, startTime: number, endTime: number): void {
        let newObject: ManiaHitObject;

        if (startTime === endTime) {
            const note = new Note();
            note.startTime = startTime;
            note.samples = this.sampleInfoListAt(startTime);
            note.column = column;

            newObject = note;
        } else {
            const holdNote = new HoldNote();
            holdNote.startTime = startTime;
            holdNote.duration = endTime - startTime;
            holdNote.column = column;
            holdNote.samples = this.hitObject.samples;
            holdNote.playSlidingSamples = true;
            holdNote.nodeSamples = this.nodeSamplesAt(startTime);

            newObject = holdNote;
        }

        pattern.add(newObject);
    }

    private sampleInfoListAt(time: number): HitSampleInfo[] {
        return this.nodeSamplesAt(time)?.at(0) ?? this.hitObject.samples;
    }

    /** Slices the source slider's repeat node samples starting at the span index corresponding to `time`. */
    private nodeSamplesAt(time: number): HitSampleInfo[][] | undefined {
        if (!isHasPathWithRepeats(this.hitObject))
            return undefined;

        const index = this.segmentDuration === 0 ? 0 : toInt((time - this.startTime) / this.segmentDuration);

        return index === 0 ? this.hitObject.nodeSamples : this.hitObject.nodeSamples.slice(index);
    }

    /** Places `noteCount` full-length hold notes across random columns, preferring columns unoccupied in {@link previousPattern} before reusing them. */
    private generateRandomHoldNotes(startTime: number, noteCount: number): Pattern {
        const pattern = new Pattern();
        const usableColumns = this.totalColumns - this.randomStart - this.previousPattern.columnWithObjects;

        let nextColumn = this.getRandomColumn();
        for (let i = 0; i < Math.min(usableColumns, noteCount); i++) {
            nextColumn = this.findAvailableColumn(nextColumn, {}, pattern, this.previousPattern);
            this.addToPattern(pattern, nextColumn, startTime, this.endTime);
        }

        for (let i = 0; i < noteCount - usableColumns; i++) {
            nextColumn = this.findAvailableColumn(nextColumn, {}, pattern);
            this.addToPattern(pattern, nextColumn, startTime, this.endTime);
        }

        return pattern;
    }

    /** Emits `noteCount` sequential tap notes spaced by {@link segmentDuration}, ensuring consecutive notes never repeat the same column. */
    private generateRandomNotes(startTime: number, noteCount: number): Pattern {
        const pattern = new Pattern();
        const xPosition = isHasXPosition(this.hitObject) ? this.hitObject.x : 0;

        let nextColumn = this.getColumn(xPosition, true);
        if (
            hasFlag(this.convertType, PatternType.ForceNotStack)
            && this.previousPattern.columnWithObjects < this.totalColumns
        )
            nextColumn = this.findAvailableColumn(nextColumn, {}, this.previousPattern);

        let lastColumn = nextColumn;

        for (let i = 0; i < noteCount; i++) {
            this.addToPattern(pattern, nextColumn, startTime, startTime);
            nextColumn = this.findAvailableColumn(nextColumn, {validation: c => c !== lastColumn});
            lastColumn = nextColumn;
            startTime += this.segmentDuration;
        }

        return pattern;
    }

    /** Generates a bouncing staircase of tap notes across every slider span, picking initial up/down direction from {@link random}. */
    private generateStair(startTime: number): Pattern {
        const pattern = new Pattern();
        const xPosition = isHasXPosition(this.hitObject) ? this.hitObject.x : 0;

        let column = this.getColumn(xPosition, true);
        let increasing = this.random.nextNumber() > 0.5;

        for (let i = 0; i <= this.spanCount; i++) {
            this.addToPattern(pattern, column, startTime, startTime);
            startTime += this.segmentDuration;

            if (increasing) {
                if (column >= this.totalColumns - 1) {
                    increasing = false;
                    column--;
                } else
                    column++;
            } else {
                if (column <= this.randomStart) {
                    increasing = true;
                    column++;
                } else
                    column--;
            }
        }

        return pattern;
    }

    /** Emits paired tap notes across every slider span separated by a random column interval, reproducing osu!stable's legacy wrap-around offset for `4K`–`8K`. */
    private generateRandomMultipleNotes(startTime: number): Pattern {
        const pattern = new Pattern();
        const legacy = this.totalColumns >= 4 && this.totalColumns <= 8;
        const interval = this.random.next(1, this.totalColumns - (legacy ? 1 : 0));
        const xPosition = isHasXPosition(this.hitObject) ? this.hitObject.x : 0;

        let nextColumn = this.getColumn(xPosition, true);
        for (let i = 0; i <= this.spanCount; i++) {
            this.addToPattern(pattern, nextColumn, startTime, startTime);
            nextColumn += interval;
            if (nextColumn >= this.totalColumns - this.randomStart)
                nextColumn = nextColumn - this.totalColumns - this.randomStart + (legacy ? 1 : 0);

            nextColumn += this.randomStart;

            if (this.totalColumns > 2)
                this.addToPattern(pattern, nextColumn, startTime, startTime);

            nextColumn = this.getRandomColumn();
            startTime += this.segmentDuration;
        }

        return pattern;
    }

    /** Caps hold-note chord probabilities for `2K`–`5K`, forces doubles on clap/finish samples outside low-probability sections, and generates random hold notes. */
    private generateNRandomNotes(startTime: number, p2: number, p3: number, p4: number): Pattern {
        switch (this.totalColumns) {
            case 2:
                p2 = 0;
                p3 = 0;
                p4 = 0;
                break;

            case 3:
                p2 = Math.min(p2, 0.1);
                p3 = 0;
                p4 = 0;
                break;

            case 4:
                p2 = Math.min(p2, 0.3);
                p3 = Math.min(p3, 0.04);
                p4 = 0;
                break;

            case 5:
                p2 = Math.min(p2, 0.34);
                p3 = Math.min(p3, 0.1);
                p4 = Math.min(p4, 0.03);
                break;
        }

        let canGenerateTwoNotes = !hasFlag(this.convertType, PatternType.LowProbability);
        canGenerateTwoNotes &&= this.hitObject.samples.some(s => this.isDoubleSample(s))
            || this.sampleInfoListAt(startTime).some(s => this.isDoubleSample(s));

        if (canGenerateTwoNotes)
            p2 = 1;

        return this.generateRandomHoldNotes(startTime, this.getRandomNoteCount(p2, p3, p4));
    }

    private isDoubleSample(sample: HitSampleInfo): boolean {
        return sample.name === HitSampleInfo.hit_clap || sample.name === HitSampleInfo.hit_finish;
    }

    /** Staggers hold notes starting one {@link segmentDuration} apart across distinct columns, all releasing simultaneously at the slider's end time. */
    private generateTiledHoldNotes(startTime: number): Pattern {
        const pattern = new Pattern();
        const columnRepeat = Math.min(this.spanCount, this.totalColumns);
        const endTime = startTime + this.segmentDuration * this.spanCount;
        const xPosition = isHasXPosition(this.hitObject) ? this.hitObject.x : 0;

        let nextColumn = this.getColumn(xPosition, true);
        if (
            hasFlag(this.convertType, PatternType.ForceNotStack)
            && this.previousPattern.columnWithObjects < this.totalColumns
        )
            nextColumn = this.findAvailableColumn(nextColumn, {}, this.previousPattern);

        for (let i = 0; i < columnRepeat; i++) {
            nextColumn = this.findAvailableColumn(nextColumn, {}, pattern);
            this.addToPattern(pattern, nextColumn, startTime, endTime);
            startTime += this.segmentDuration;
        }

        return pattern;
    }

    /** Places one full-duration hold note and accompanies each slider span (optionally skipping the head without whistle/finish/clap samples) with tap notes in other columns. */
    private generateHoldAndNormalNotes(startTime: number): Pattern {
        const pattern = new Pattern();
        const xPosition = isHasXPosition(this.hitObject) ? this.hitObject.x : 0;

        let holdColumn = this.getColumn(xPosition, true);
        if (
            hasFlag(this.convertType, PatternType.ForceNotStack)
            && this.previousPattern.columnWithObjects < this.totalColumns
        )
            holdColumn = this.findAvailableColumn(holdColumn, {}, this.previousPattern);

        this.addToPattern(pattern, holdColumn, startTime, this.endTime);

        let nextColumn = this.getRandomColumn();

        let noteCount = 0;
        if (this.conversionDifficulty > 6.5)
            noteCount = this.getRandomNoteCount(0.63, 0);
        else if (this.conversionDifficulty > 4)
            noteCount = this.getRandomNoteCount(this.totalColumns < 6 ? 0.12 : 0.45, 0);
        else if (this.conversionDifficulty > 2.5)
            noteCount = this.getRandomNoteCount(this.totalColumns < 6 ? 0 : 0.24, 0);

        noteCount = Math.min(this.totalColumns - 1, noteCount);

        const ignoreHead = !this.sampleInfoListAt(startTime).some(
            s =>
                s.name === HitSampleInfo.hit_whistle
                || s.name === HitSampleInfo.hit_finish
                || s.name === HitSampleInfo.hit_clap
        );
        const rowPattern = new Pattern();

        for (let i = 0; i <= this.spanCount; i++) {
            if (!(ignoreHead && startTime === this.startTime)) {
                for (let j = 0; j < noteCount; j++) {
                    nextColumn = this.findAvailableColumn(
                        nextColumn, {validation: c => c !== holdColumn}, rowPattern
                    );
                    this.addToPattern(rowPattern, nextColumn, startTime, startTime);
                }
            }

            pattern.add(rowPattern);
            rowPattern.clear();
            startTime += this.segmentDuration;
        }

        return pattern;
    }
}

/** Converts a non-mania spinner into either a single {@link HoldNote} (when duration is at least `100` ms) or a single {@link Note}. */
export class SpinnerPatternGenerator extends LegacyPatternGenerator {
    private readonly endTime: number;
    private readonly convertType: PatternType;

    /**
     * Initializes a spinner pattern generator, resolving its integer end time and enabling anti-stacking unless every column was occupied in `previousPattern`.
     *
     * @param random - Shared {@link LegacyRandom} stream.
     * @param hitObject - Source spinner hit object.
     * @param beatmap - Source beatmap.
     * @param previousPattern - Preceding generated pattern.
     * @param totalColumns - Total column count of the target mania beatmap.
     */
    constructor(
        random: LegacyRandom, hitObject: HitObject, beatmap: Beatmap, previousPattern: Pattern, totalColumns: number
    ) {
        super(random, hitObject, beatmap, previousPattern, totalColumns);

        this.endTime = isHasDuration(this.hitObject) ? toInt(this.hitObject.endTime) : 0;
        this.convertType = previousPattern.columnWithObjects === totalColumns
            ? PatternType.None
            : PatternType.ForceNotStack;
    }

    /** Places a hold note (for spinners `>= 100` ms) or tap note in a random available column, or in column `0` for short (`< 1000` ms) 8K spinners with a finish sample. */
    public override generate(): Pattern[] {
        const pattern = new Pattern();
        const generateHold = this.endTime - this.hitObject.startTime >= 100;

        switch (this.totalColumns) {
            case 8:
                if (
                    this.hitObject.samples.some(s => s.name === HitSampleInfo.hit_finish)
                    && this.endTime - this.hitObject.startTime < 1000
                ) {
                    this.addToPattern(pattern, 0, generateHold);
                    break;
                }

                this.addToPattern(pattern, this._getRandomColumn(), generateHold);
                break;

            default:
                this.addToPattern(pattern, this._getRandomColumn(0), generateHold);
                break;
        }

        return [pattern];
    }

    /** Appends either a {@link HoldNote} (with normal-only head samples and full tail samples) or a {@link Note} to `pattern`. */
    private addToPattern(pattern: Pattern, column: number, holdNote: boolean): void {
        let newObject: ManiaHitObject;

        if (holdNote) {
            const hold = new HoldNote();
            hold.startTime = this.hitObject.startTime;
            hold.duration = this.endTime - this.hitObject.startTime;
            hold.column = column;
            hold.samples = this.hitObject.samples;
            hold.nodeSamples = [
                this.hitObject.samples.filter(s => s.name === HitSampleInfo.hit_normal),
                this.hitObject.samples
            ];

            newObject = hold;
        } else {
            const note = new Note();
            note.startTime = this.hitObject.startTime;
            note.samples = this.hitObject.samples;
            note.column = column;

            newObject = note;
        }

        pattern.add(newObject);
    }

    private _getRandomColumn(lowerBound?: number): number {
        if ((this.convertType & PatternType.ForceNotStack) > 0)
            return this.findAvailableColumn(
                this.getRandomColumn(lowerBound), {lowerBound: lowerBound}, this.previousPattern
            );

        return this.findAvailableColumn(this.getRandomColumn(lowerBound), {lowerBound: lowerBound});
    }
}

/** Converts native osu!mania objects and hold notes directly into their matching {@link Note} or {@link HoldNote} without randomized pattern generation. */
export class PassThroughPatternGenerator extends LegacyPatternGenerator {
    /**
     * Initializes a pass-through pattern generator for a native mania hit object or hold note.
     *
     * @param random - Shared {@link LegacyRandom} stream (unused by pass-through conversion).
     * @param hitObject - Source hit object to map directly by X position.
     * @param beatmap - Source beatmap.
     * @param previousPattern - Preceding generated pattern.
     * @param totalColumns - Total column count of the target mania beatmap.
     */
    constructor(
        random: LegacyRandom, hitObject: HitObject, beatmap: Beatmap, previousPattern: Pattern, totalColumns: number
    ) {
        super(random, hitObject, beatmap, previousPattern, totalColumns);
    }

    /** Maps the object's X coordinate directly to a column and emits a {@link HoldNote} if it has a duration (enabling sliding samples for sliders) or a {@link Note} otherwise. */
    public override generate(): Pattern[] {
        const xPosition = isHasXPosition(this.hitObject) ? this.hitObject.x : 0;
        const column = this.getColumn(xPosition);
        const pattern = new Pattern();

        if (isHasDuration(this.hitObject)) {
            const playSlidingSamples = (
                isHasLegacyHitObjectType(this.hitObject)
                && this.hitObject.legacyType === LegacyHitObjectType.Slider
            ) || isHasPath(this.hitObject);

            const holdNote = new HoldNote();
            holdNote.startTime = this.hitObject.startTime;
            holdNote.duration = this.hitObject.duration;
            holdNote.column = column;
            holdNote.samples = this.hitObject.samples;
            holdNote.playSlidingSamples = playSlidingSamples;
            holdNote.nodeSamples = isHasRepeats(this.hitObject)
                ? this.hitObject.nodeSamples
                : HoldNote.createDefaultNodeSamples(this.hitObject);

            pattern.add(holdNote);
        } else {
            const note = new Note();
            note.startTime = this.hitObject.startTime;
            note.samples = this.hitObject.samples;
            note.column = column;

            pattern.add(note);
        }

        return [pattern];
    }
}