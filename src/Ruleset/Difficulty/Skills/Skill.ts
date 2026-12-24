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

import type {Mod} from "../../Mods/Mod";
import type {DifficultyHitObject} from "../DifficultyHitObject";

/** Base evaluator that processes {@link DifficultyHitObject} instances sequentially to produce a scalar difficulty value. */
export abstract class Skill {
    /** Per-object difficulty values recorded in processing order by {@link process}. */
    protected readonly objectDifficulties: number[] = [];

    /**
     * Initializes a skill evaluator with the active mods.
     *
     * @param mods - Mods active during difficulty calculation.
     */
    protected constructor(
        protected readonly mods: Mod[] = []
    ) {
    }

    /** Per-object difficulty values accumulated so far during processing. */
    public get getObjectDifficulties(): number[] {
        return this.objectDifficulties;
    }

    /**
     * Evaluates a single difficulty hit object via {@link processInternal} and records its resulting value.
     *
     * @param current - Next difficulty hit object in the beatmap sequence.
     */
    public process(current: DifficultyHitObject): void {
        const difficultyValue = this.processInternal(current);
        this.objectDifficulties.push(difficultyValue);
    }

    /** Aggregate difficulty rating computed from all processed objects. */
    public abstract get difficultyValue(): number

    /**
     * Computes the difficulty contribution of a single hit object and updates internal skill state.
     *
     * @param current - Difficulty hit object to evaluate.
     */
    protected abstract processInternal(current: DifficultyHitObject): number
}