// MIT License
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
//

import {assertNestedLimit} from "../../core/curve/slider-events";
import {approxEqual, clamp} from "../../core/math";
import {applyDifficultyMods, type ResolvedMods} from "../../core/mods";
import {adjustedBeatLength} from "../../core/scaling";
import {activeIndexAt, beatLengthAt, scrollSpeedAt} from "../../core/search";
import {type BeatmapData, SoundFlag, type TimingTable} from "../../core/types";
import {taikoTimingWindows} from "../../core/windows";
import {TaikoHitType, TaikoObjectKind, type TaikoPreparedMap} from "./types";

const BASE_SCORING_DISTANCE = 100;
// Float32 literal matches osu! C# `TaikoBeatmapConverter.VELOCITY_MULTIPLIER` (1.4f).
const TAIKO_VELOCITY_MULTIPLIER = Math.fround(1.4);
// Whistle or Clap hitsounds map to Rim (Kat); all others map to Centre (Don).
const RIM_MASK = SoundFlag.Whistle | SoundFlag.Clap;

/** Prepared osu!taiko beatmap together with its unscaled timing windows (in ms). */
export interface TaikoPreparedBundle {
    readonly map: TaikoPreparedMap;
    readonly greatWindow: number;
    readonly okWindow: number;
}

interface RawTaikoObject {
    kind: TaikoObjectKind;
    hitType: TaikoHitType;
    isStrong: number;
    startTime: number;
    endTime: number;
}

interface EffectTable {
    readonly times: number[];
    readonly kiai: number[];
    readonly speeds: number[];
}

/**
 * Converts a parsed beatmap (native osu!taiko or any other osu! mode) into a sorted
 * Structure-of-Arrays {@link TaikoPreparedMap} with resolved scroll speeds, beat lengths,
 * and mod-adjusted timing windows.
 *
 * @param beatmap - Parsed beatmap data.
 * @param mods - Resolved osu!taiko mod state.
 * @returns Prepared map buffers and unscaled GREAT/OK timing windows.
 */
export function prepareTaikoBeatmap(beatmap: BeatmapData, mods: ResolvedMods): TaikoPreparedBundle {
    const baseDiff = beatmap.difficulty;
    const eff = applyDifficultyMods(baseDiff, mods);
    const windows = taikoTimingWindows(eff.od);
    const timing = beatmap.timing;

    const isNativeTaiko = beatmap.mode === "taiko";
    const isOsuConvert = beatmap.mode === "osu";
    const isManiaConvert = beatmap.mode === "mania";
    const isConvert = !isNativeTaiko;

    const raw = beatmap.objects;
    const converted: RawTaikoObject[] = [];

    // Stage 1: Convert source objects into raw taiko Hits, DrumRolls, and Swells.
    for (let i = 0; i < raw.length; i++) {
        const obj = raw[i];

        if (obj.kind === "slider") {
            const spans = obj.repeats + 1;
            let dist = obj.expectedDistance ?? 0;
            dist *= TAIKO_VELOCITY_MULTIPLIER;
            dist *= spans;

            const baseBeatLen = beatLengthAt(timing, obj.startTime);
            const sv = clamp(obj.sliderVelocity, 0.1, 10);
            let beatLen = adjustedBeatLength(sv, baseBeatLen, "taiko");

            const scoringPointDist =
                (BASE_SCORING_DISTANCE * (baseDiff.sliderMultiplier * TAIKO_VELOCITY_MULTIPLIER)) /
                baseDiff.sliderTickRate;
            const taikoVel = scoringPointDist * baseDiff.sliderTickRate;
            // Integer truncation matches osu! C# `(int)(dist / taikoVel * beatLen)`.
            const taikoDuration = ((dist / taikoVel) * beatLen) | 0;

            let shouldConvert = false;
            let tickSpacing = 0;

            // Non-native sliders shorter than two beats expand into discrete Hit ticks.
            if (!isNativeTaiko) {
                const osuVel = taikoVel * (1000 / beatLen);
                // Beatmap format v8+ ignores SV when computing converted tick spacing.
                if (beatmap.formatVersion >= 8)
                    beatLen = baseBeatLen;

                tickSpacing = Math.min(beatLen / baseDiff.sliderTickRate, taikoDuration / spans);
                shouldConvert = tickSpacing > 0 && (dist / osuVel) * 1000 < 2 * beatLen;
            }

            if (shouldConvert) {
                const nodeSounds = obj.nodeSoundFlags;
                let nodeIdx = 0;

                // Small `tickSpacing / 8` epsilon avoids dropping the final tail tick due to fp error.
                for (
                    let t = obj.startTime;
                    t <= obj.startTime + taikoDuration + tickSpacing / 8;
                    t += tickSpacing
                ) {
                    const sf = nodeSounds !== undefined ? nodeSounds[nodeIdx] : obj.soundFlags;
                    converted.push({
                        kind: TaikoObjectKind.Hit,
                        hitType: (sf & RIM_MASK) !== 0 ? TaikoHitType.Rim : TaikoHitType.Centre,
                        isStrong: (sf & SoundFlag.Finish) !== 0 ? 1 : 0,
                        startTime: t,
                        endTime: t
                    });

                    assertNestedLimit(converted.length);

                    if (nodeSounds !== undefined)
                        nodeIdx = (nodeIdx + 1) % nodeSounds.length;

                    if (approxEqual(0, tickSpacing))
                        break;
                }
            } else {
                converted.push({
                    kind: TaikoObjectKind.DrumRoll,
                    hitType: TaikoHitType.Centre,
                    isStrong: (obj.soundFlags & SoundFlag.Finish) !== 0 ? 1 : 0,
                    startTime: obj.startTime,
                    endTime: obj.startTime + taikoDuration
                });
            }
        } else if (obj.kind === "spinner" || obj.kind === "hold") {
            converted.push({
                kind: TaikoObjectKind.Swell,
                hitType: TaikoHitType.Centre,
                isStrong: 0,
                startTime: obj.startTime,
                endTime: obj.endTime
            });
        } else {
            converted.push({
                kind: TaikoObjectKind.Hit,
                hitType: (obj.soundFlags & RIM_MASK) !== 0 ? TaikoHitType.Rim : TaikoHitType.Centre,
                isStrong: (obj.soundFlags & SoundFlag.Finish) !== 0 ? 1 : 0,
                startTime: obj.startTime,
                endTime: obj.startTime
            });
        }
    }

    converted.sort((a, b) => a.startTime - b.startTime);

    // Stage 2: Post-process convert-specific quirks (mania chords and osu! SV effect points).
    const finalObjects = isManiaConvert ? collapseManiaChords(converted) : converted;
    const osuEffects = isOsuConvert ? buildOsuConvertEffects(beatmap) : undefined;
    const osuEffectTimes = osuEffects !== undefined ? Float64Array.from(osuEffects.times) : undefined;

    // Stage 3: Pack objects into SoA typed buffers and resolve per-object timing metadata.
    const n = finalObjects.length;
    const kind = new Uint8Array(n);
    const hitType = new Uint8Array(n);
    const isStrong = new Uint8Array(n);
    const startTime = new Float64Array(n);
    const endTime = new Float64Array(n);
    const scrollSpeed = new Float64Array(n);
    const beatLength = new Float64Array(n);

    const clockRate = mods.clockRate;
    let maxCombo = 0;

    for (let i = 0; i < n; i++) {
        const o = finalObjects[i];
        kind[i] = o.kind;
        hitType[i] = o.hitType;
        isStrong[i] = o.isStrong;
        startTime[i] = o.startTime;
        endTime[i] = o.endTime;

        if (o.kind === TaikoObjectKind.Hit)
            maxCombo++;

        // Round-trip through `clockRate` to reproduce osu! C# floating-point boundary lookups.
        const queryTime = (o.startTime / clockRate) * clockRate;
        beatLength[i] = beatLengthAt(timing, queryTime);
        scrollSpeed[i] =
            osuEffects !== undefined && osuEffectTimes !== undefined
                ? lookupConvertedScrollSpeed(osuEffectTimes, osuEffects.speeds, queryTime)
                : scrollSpeedAt(timing, queryTime);
    }

    const map: TaikoPreparedMap = {
        count: n,
        kind,
        hitType,
        isStrong,
        startTime,
        endTime,
        scrollSpeed,
        beatLength,
        sliderMultiplier: eff.sliderMultiplier,
        maxCombo,
        isConvert,
        isOsuConvert
    };

    return {
        map,
        greatWindow: windows.great,
        okWindow: windows.ok
    };
}

/**
 * Collapses simultaneous objects from osu!mania converts into a single taiko object per
 * timestamp, upgrading multi-note non-swell chords to strong hits.
 */
function collapseManiaChords(sorted: RawTaikoObject[]): RawTaikoObject[] {
    const out: RawTaikoObject[] = [];
    const n = sorted.length;
    let i = 0;

    while (i < n) {
        const first = sorted[i];
        let j = i + 1;

        while (j < n && sorted[j].startTime === first.startTime) {
            j++;
        }

        if (j - i > 1 && first.kind !== TaikoObjectKind.Swell)
            first.isStrong = 1;

        out.push(first);
        i = j;
    }

    return out;
}

/**
 * Reconstructs osu!taiko scroll-speed effect points for osu!standard converts by merging base
 * timing effects with synthetic effect points injected at slider velocity transitions.
 */
function buildOsuConvertEffects(beatmap: BeatmapData): EffectTable {
    const timing = beatmap.timing;
    const times: number[] = [];
    const kiai: number[] = [];
    const speeds: number[] = [];

    deduplicateBaseEffects(timing, times, kiai, speeds);

    let lastScrollSpeed = 1;
    const objs = beatmap.objects;

    for (let i = 0; i < objs.length; i++) {
        const obj = objs[i];
        if (obj.kind !== "slider")
            continue;

        const nextSpeed = clamp(obj.sliderVelocity, 0.1, 10);
        if (approxEqual(lastScrollSpeed, nextSpeed, Number.MIN_VALUE))
            continue;

        const clampedSpeed = clamp(nextSpeed, 0.01, 10);
        const curIdx = findEffectIndex(times, obj.startTime);
        const curKiai = curIdx >= 0 ? kiai[curIdx] : 0;
        const curSpeed = curIdx >= 0 ? speeds[curIdx] : 1;

        lastScrollSpeed = nextSpeed;

        if (curSpeed === clampedSpeed)
            continue;

        if (curIdx >= 0 && times[curIdx] === obj.startTime) {
            speeds[curIdx] = clampedSpeed;
        } else {
            const insertAt = curIdx + 1;
            times.splice(insertAt, 0, obj.startTime);
            kiai.splice(insertAt, 0, curKiai);
            speeds.splice(insertAt, 0, clampedSpeed);
        }
    }

    return {times, kiai, speeds};
}

/**
 * Copies base timing effect points into parallel arrays, clamping scroll speeds to `[0.01, 10]`
 * and coalescing coincident or no-op transitions.
 */
function deduplicateBaseEffects(
    timing: TimingTable,
    times: number[],
    kiai: number[],
    speeds: number[]
): void {
    const srcTimes = timing.effectTimes;
    const srcKiai = timing.kiaiFlags;
    const srcSpeeds = timing.scrollSpeeds;

    for (let i = 0; i < srcTimes.length; i++) {
        const t = srcTimes[i];
        const k = srcKiai[i];
        const s = clamp(srcSpeeds[i], 0.01, 10);

        const prevIdx = times.length - 1;
        const prevK = prevIdx >= 0 ? kiai[prevIdx] : 0;
        const prevS = prevIdx >= 0 ? speeds[prevIdx] : 1;

        if (prevIdx >= 0 && times[prevIdx] === t) {
            kiai[prevIdx] = k;
            speeds[prevIdx] = s;
        } else if (k !== prevK || s !== prevS) {
            times.push(t);
            kiai.push(k);
            speeds.push(s);
        }
    }
}

/**
 * Binary-searches sorted effect timestamps for the latest entry at or before `time`
 * (`-1` if `time` precedes all entries).
 */
function findEffectIndex(times: readonly number[], time: number): number {
    let lo = 0;
    let hi = times.length;

    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (times[mid] <= time)
            lo = mid + 1;
        else
            hi = mid;
    }

    return lo - 1;
}

/** Returns the active converted scroll speed at `time`, defaulting to `1` before the first point. */
function lookupConvertedScrollSpeed(times: Float64Array, speeds: readonly number[], time: number): number {
    const idx = activeIndexAt(times, time);
    return idx >= 0 ? speeds[idx] : 1;
}
