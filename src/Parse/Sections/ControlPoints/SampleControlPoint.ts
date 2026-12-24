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

import {clamp} from "../../../Utils/MathUtils";
import {type HitSampleInfo, LegacyHitSampleInfo} from "../../Audio";
import {ControlPoint} from "./ControlPoint";

/** Control point specifying the default hit sound sample bank and playback volume. */
export class SampleControlPoint extends ControlPoint {
    /** Fallback sample bank name (`"normal"`). */
    public static readonly default_bank = "normal";
    /** Frozen fallback instance with {@link default_bank} and volume `100`. */
    public static readonly default = Object.freeze(new SampleControlPoint()) as SampleControlPoint;

    private _sampleVolume = 100;

    /** Sample bank name applied to hit objects (`"normal"`, `"soft"`, or `"drum"`). */
    public sampleBank = SampleControlPoint.default_bank;

    /**
     * Default hit sound playback volume percentage.
     * Assigning a new value clamps it to `[0, 100]`.
     */
    public get sampleVolume(): number {
        return this._sampleVolume;
    }

    public set sampleVolume(value: number) {
        this._sampleVolume = clamp(value, 0, 100);
    }

    /**
     * Returns a copy of `hitSampleInfo` with this control point's {@link sampleVolume} applied
     * whenever the sample's own volume is `0`.
     *
     * @param hitSampleInfo - Hit sample to resolve default volume onto.
     */
    public applyTo(hitSampleInfo: HitSampleInfo): HitSampleInfo {
        return hitSampleInfo.createWith(
            undefined, hitSampleInfo.bank, undefined,
            hitSampleInfo.volume > 0 ? hitSampleInfo.volume : this.sampleVolume
        );
    }

    /** Returns `true` when `controlPoint` is a {@link SampleControlPoint} with identical {@link sampleBank} and {@link sampleVolume}. */
    public override isRedundant(controlPoint?: ControlPoint): boolean {
        return controlPoint instanceof SampleControlPoint
            && this.sampleBank === controlPoint.sampleBank
            && this.sampleVolume === controlPoint.sampleVolume;
    }

    public override copyFrom(other: ControlPoint) {
        this.sampleBank = (other as SampleControlPoint).sampleBank;
        this.sampleVolume = (other as SampleControlPoint).sampleVolume;

        super.copyFrom(other);
    }
}

/** Extension of {@link SampleControlPoint} adding osu! stable's numeric custom sample bank index. */
export class LegacySampleControlPoint extends SampleControlPoint {
    /** Legacy custom sample set index (`0` = default, `1` = beatmap custom, `>= 2` = numbered custom set). */
    public customSampleBank = 0;

    /**
     * Applies this control point's bank, volume, and {@link customSampleBank} to a {@link LegacyHitSampleInfo}
     * wherever those fields were not explicitly specified on the sample.
     * Falls back to {@link SampleControlPoint.applyTo} for non-legacy samples.
     *
     * @param hitSampleInfo - Hit sample to resolve legacy defaults onto.
     */
    public override applyTo(hitSampleInfo: HitSampleInfo): HitSampleInfo {
        if (hitSampleInfo instanceof LegacyHitSampleInfo)
            return hitSampleInfo.legacyCreateWith(
                undefined,
                hitSampleInfo.bankSpecified ? hitSampleInfo.bank : this.sampleBank,
                hitSampleInfo.volume > 0 ? hitSampleInfo.volume : this.sampleVolume,
                undefined,
                hitSampleInfo.customSampleBank > 0 ? hitSampleInfo.customSampleBank : this.customSampleBank
            );

        return super.applyTo(hitSampleInfo);
    }

    /** Returns `true` when `controlPoint` is a {@link LegacySampleControlPoint} with identical bank, volume, and {@link customSampleBank}. */
    public override isRedundant(controlPoint?: ControlPoint): boolean {
        return super.isRedundant(controlPoint)
            && controlPoint instanceof LegacySampleControlPoint
            && this.customSampleBank === controlPoint.customSampleBank;
    }

    public override copyFrom(other: ControlPoint) {
        this.customSampleBank = (other as LegacySampleControlPoint).customSampleBank;

        super.copyFrom(other);
    }
}