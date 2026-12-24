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

import {addInPlace, remove, sum} from "../../../Utils/Array";
import {logistic} from "../../../Utils/DiffUtils";
import {roundHalfEven} from "../../../Utils/MathUtils";
import type {Mod} from "../../Mods/Mod";
import type {DifficultyHitObject} from "../DifficultyHitObject";
import {Skill} from "./Skill";

/**
 * Strain skill using variable-length sections bounded by {@link maxSectionLength} instead of a fixed time grid.
 * Opening a new section whenever a higher strain peak arrives avoids grid-alignment artifacts,
 * while pruning the lowest peaks once retained section duration exceeds a cap derived from {@link decayWeight}.
 */
export abstract class VariableLengthStrainSkill extends Skill {
    private readonly maxStoredLength: number;
    private currentSectionBegin: number = 0;
    private currentSectionPeak: number = 0;
    private currentSectionEnd: number = 0;
    private strainPeaks: StrainPeak[] = [];
    private totalLength: number = 0;
    private readonly queuedStrains: { strainValue: number, startTime: number }[] = [];
    private finalPeak?: StrainPeak;

    /**
     * Initializes a variable-length strain skill.
     *
     * @param mods - Mods active during difficulty calculation.
     * @param decayWeight - Exponential decay factor used to weight peaks and size the retained peak window (defaults to `0.9`).
     * @param maxSectionLength - Maximum duration of a single strain section in milliseconds (defaults to `400`).
     */
    protected constructor(
        mods: Mod[],
        protected readonly decayWeight: number = 0.9,
        protected readonly maxSectionLength: number = 400
    ) {
        super(mods);
        this.maxStoredLength = 11 / (1 - decayWeight);
    }

    /**
     * Strain peaks sorted in descending order of {@link StrainPeak.value}.
     * Lazily inserts the active section's trailing peak on first read after processing.
     */
    public get CurrentStrainPeaks(): StrainPeak[] {
        if (this.finalPeak === undefined) {
            this.finalPeak = new StrainPeak(this.currentSectionPeak, this.currentSectionEnd - this.currentSectionBegin);
            addInPlace(this.strainPeaks, this.finalPeak, (a, b) => b.value - a.value);
        }

        return this.strainPeaks;
    }

    /**
     * Estimates the effective count of difficult objects by scoring each object's strain through a logistic curve
     * relative to the consistent top strain (`difficultyValue * (1 - decayWeight)`).
     *
     * @param difficultyValue - Aggregate difficulty value for this skill.
     */
    public countTopWeightedStrains(difficultyValue: number): number {
        if (this.objectDifficulties.length === 0)
            return 0;

        const consistentTopStrain = difficultyValue * (1 - this.decayWeight);

        if (consistentTopStrain === 0)
            return this.objectDifficulties.length;

        return sum(
            this.objectDifficulties, s => logistic(
                s / consistentTopStrain, 0.88, 10, 1.1
            )
        );
    }

    /**
     * Computes the strain value at the given hit object.
     *
     * @param current - Difficulty hit object to evaluate.
     */
    protected abstract strainValueAt(current: DifficultyHitObject): number

    /**
     * Computes the starting strain carried into a newly opened section boundary.
     *
     * @param time - Section start timestamp, in milliseconds.
     * @param current - Next difficulty hit object occurring after the section boundary.
     */
    protected abstract calculateInitialStrain(time: number, current: DifficultyHitObject): number

    /**
     * Backfills completed sections up to `current.startTime`, evaluates {@link strainValueAt},
     * and either opens a new section immediately on a higher peak or queues lower peaks in
     * monotonic descending order for subsequent section boundaries.
     *
     * @param current - Difficulty hit object to process.
     */
    protected override processInternal(current: DifficultyHitObject): number {
        if (current.index === 0) {
            this.currentSectionBegin = current.startTime;
            this.currentSectionEnd = this.currentSectionBegin + this.maxSectionLength;
            this.currentSectionPeak = this.strainValueAt(current);

            return this.currentSectionPeak;
        }

        this.backfillPeaks(current);
        const currentStrain = this.strainValueAt(current);

        if (currentStrain > this.currentSectionPeak) {
            this.queuedStrains.length = 0;
            this.saveCurrentPeak(current.startTime - this.currentSectionBegin);
            this.currentSectionBegin = current.startTime;
            this.currentSectionEnd = this.currentSectionBegin + this.maxSectionLength;
            this.currentSectionPeak = currentStrain;
        } else {
            while (this.queuedStrains.length > 0 && this.queuedStrains.at(-1)!.strainValue < currentStrain) {
                this.queuedStrains.pop();
            }

            this.queuedStrains.push({strainValue: currentStrain, startTime: current.startTime});
        }

        return currentStrain;
    }

    /** Finalizes all elapsed sections before `current.startTime`, promoting queued sub-peaks when available or advancing by {@link maxSectionLength}. */
    private backfillPeaks(current: DifficultyHitObject): void {
        while (current.startTime > this.currentSectionEnd) {
            this.saveCurrentPeak(this.currentSectionEnd - this.currentSectionBegin);
            this.currentSectionBegin = this.currentSectionEnd;

            if (this.queuedStrains.length > 0) {
                const {strainValue, startTime} = this.queuedStrains[0];
                this.queuedStrains.splice(0, 1);
                this.currentSectionEnd = startTime + this.maxSectionLength;
                this.startNewSectionFrom(this.currentSectionBegin, current);
                this.currentSectionPeak = Math.max(this.currentSectionPeak, strainValue);
            } else {
                this.currentSectionEnd = this.currentSectionBegin + this.maxSectionLength;
                this.startNewSectionFrom(this.currentSectionBegin, current);
            }
        }
    }

    /** Inserts the current section peak into the descending peak list and prunes the lowest peaks once total retained duration exceeds the storage limit. */
    private saveCurrentPeak(sectionLength: number): void {
        if (this.finalPeak !== undefined) {
            remove(this.strainPeaks, this.finalPeak);
            this.finalPeak = undefined;
        }

        const peak = new StrainPeak(this.currentSectionPeak, sectionLength);
        addInPlace(this.strainPeaks, peak, (a, b) => b.value - a.value);
        this.totalLength += sectionLength;

        while (this.totalLength > this.maxStoredLength * this.maxSectionLength) {
            this.totalLength -= this.strainPeaks.at(-1)!.sectionLength;
            this.strainPeaks.pop();
        }
    }

    private startNewSectionFrom(time: number, current: DifficultyHitObject): void {
        this.currentSectionPeak = this.calculateInitialStrain(time, current);
    }
}

/** Peak strain value recorded over a variable-length section in {@link VariableLengthStrainSkill}. */
export class StrainPeak {
    /**
     * Creates a strain peak record, rounding {@link sectionLength} with banker's rounding (half-to-even).
     *
     * @param value - Peak strain reached during the section.
     * @param sectionLength - Duration of the section in milliseconds (rounded half-to-even).
     */
    constructor(
        public readonly value: number,
        public readonly sectionLength: number
    ) {
        this.sectionLength = roundHalfEven(sectionLength);
    }
}