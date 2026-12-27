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

import {pow} from "../../Utils/DiffUtils.ts";
import {StrainPeak} from "./Skills/VariableLengthStrainSkill.ts";

// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class HarmonicSeries {
    public static reduce(
        difficulties: number[], harmonicScale = 1, decayExponent = 0.9
    ): { difficulty: number, weightSum: number } {
        if (difficulties.length === 0)
            return {difficulty: 0, weightSum: 0}

        let difficulty = 0
        let index = 0
        let objectWeightSum = 0

        for (const obj of difficulties.filter(v => v > 0).sort((a, b) => b - a)) {
            const weight = (1 + harmonicScale / (1 + index)) /
                (pow(index, decayExponent) + 1 + harmonicScale / (1 + index))

            objectWeightSum += weight
            difficulty += obj * weight
            index += 1
        }

        return {difficulty, weightSum: objectWeightSum}
    }
}

// biome-ignore lint/complexity/noStaticOnlyClass: <Organization>
export class GeometricSeries {
    public static reduce(difficulties: number[], decayWeight = 0.9): number {
        let difficulty = 0
        let weight = 1

        for (const strain of difficulties.filter(v => v > 0).sort((a, b) => b - a)) {
            difficulty += strain * weight
            weight *= decayWeight
        }

        return difficulty
    }

    public static reduceStrains(strains: StrainPeak[], decayWeight = 0.9, maxSectionLength = 400): number {
        let difficulty = 0
        let time = 0


        for (
            const strain of strains.filter(v => v.value > 0).sort(
                (a, b) => b.value - a.value)
            ) {
            const startTime = time
            const endTime = time + strain.sectionLength / maxSectionLength
            const weight = pow(decayWeight, startTime) - pow(decayWeight, endTime)

            difficulty += strain.value * weight
            time = endTime
        }

        return difficulty / Math.log(1 / decayWeight)
    }
}