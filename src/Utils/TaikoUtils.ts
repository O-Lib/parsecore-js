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

import type {HasInterval} from "../Interfaces/HitObjects/HasInterval";
import type {TaikoDifficultyHitObject} from "../RulesetTaiko/Difficulty/Preprocessing/TaikoDifficultyHitObject";
import {toInt} from "./ConvertNumber";
import {almostEquals} from "./Precision";

/** Groups near-identical taiko hit intervals together to eliminate minor timing jitter before difficulty analysis. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class DeltaTimeNormaliser {
    /**
     * Clusters hit objects' unique `deltaTime` values within `marginOfError` milliseconds of each cluster's
     * lowest value and maps every hit object to its cluster's median delta time.
     *
     * @param hitObjects - Taiko difficulty hit objects to normalize.
     * @param marginOfError - Maximum spread in milliseconds from a cluster's minimum value.
     * @returns Map from each hit object to its normalized delta time in milliseconds.
     */
    public static normalise(
        hitObjects: readonly TaikoDifficultyHitObject[], marginOfError: number
    ): Map<TaikoDifficultyHitObject, number> {
        const deltaTimes = [...new Set(hitObjects.map(h => h.deltaTime))]
            .sort((a, b) => a - b);

        const sets: number[][] = [];
        let current: number[] | undefined;

        for (const value of deltaTimes) {
            if (current !== undefined && Math.abs(value - current[0]) <= marginOfError) {
                current.push(value);
                continue;
            }

            current = [value];
            sets.push(current);
        }

        const medianLookup = new Map<number, number>();

        for (const set of sets) {
            set.sort((a, b) => a - b);
            const mid = toInt(set.length / 2);
            const median = set.length % 2 === 1
                ? set[mid]
                : (set[mid - 1] + set[mid]) / 2;

            for (const value of set)
                medianLookup.set(value, median);
        }

        return new Map<TaikoDifficultyHitObject, number>(
            hitObjects.map(h => [h, medianLookup.get(h.deltaTime) ?? h.deltaTime])
        );
    }
}

/** Splits sequential objects into rhythm groups based on consistency between adjacent intervals. */
// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class IntervalGroupingUtils {
    /** Tolerance in milliseconds within which consecutive intervals are treated as equal. */
    public static readonly margin_of_error = 5;

    /**
     * Partitions `objects` into contiguous groups of elements sharing consistent intervals
     * within {@link margin_of_error} milliseconds.
     * When the interval increases beyond the tolerance, the current element closes its group;
     * when it decreases, the current element begins the next group.
     *
     * @param objects - Ordered sequence of objects exposing an `interval` in milliseconds.
     */
    public static groupByInterval<T extends HasInterval>(objects: readonly T[]): T[][] {
        const groups: T[][] = [];

        let i = 0;

        const createNextGroup = (objects: readonly T[]) => {
            const groupedObjects = [objects[i]];
            i++;

            while (i < objects.length - 1) {
                if (!almostEquals(objects[i].interval, objects[i + 1].interval, IntervalGroupingUtils.margin_of_error)) {
                    if (objects[i + 1].interval > objects[i].interval + IntervalGroupingUtils.margin_of_error) {
                        groupedObjects.push(objects[i]);
                        i++;
                    }

                    return groupedObjects;
                }

                groupedObjects.push(objects[i]);
                i++;
            }

            if (
                objects.length > 2 &&
                i < objects.length &&
                almostEquals(
                    objects.at(-1)!.interval,
                    objects.at(-2)!.interval,
                    IntervalGroupingUtils.margin_of_error
                )
            ) {
                groupedObjects.push(objects[i]);
                i++;
            }

            return groupedObjects;
        };

        while (i < objects.length) {
            groups.push(createNextGroup(objects));
        }

        return groups;
    }
}