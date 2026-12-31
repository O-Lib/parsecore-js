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

import {clamp} from "./math";
import {assertValidModSet, type ModAcronym} from "./mod-rules";
import type {DifficultyParams, GameMode} from "./types";

export type {ModAcronym};

// Float32 difficulty multipliers matching osu!lazer ModEasy / ModHardRock.
const EZ_RATIO = Math.fround(0.5);
const HR_RATIO = Math.fround(1.4);
const HR_CS_RATIO = Math.fround(1.3);
// osu!taiko scroll-velocity multipliers applied by HR and EZ.
const TAIKO_HR_SV = (1.4 * 4) / 3;
const TAIKO_EZ_SV = 0.8;

/**
 * Compact internal bitmask flags for mods that affect difficulty or performance
 * calculation.
 *
 * Note: These bit positions are internal to parsecore-js and differ from the
 * legacy osu! API v1 bitmask (which is decoded by {@link resolveMods}).
 */
export const ModFlag = {
    /** No mods active. */
    None: 0,
    /** No Fail (`NF`). */
    NF: 1 << 0,
    /** Easy (`EZ`). */
    EZ: 1 << 1,
    /** Touch Device (`TD`). */
    TD: 1 << 2,
    /** Hidden (`HD`). */
    HD: 1 << 3,
    /** Hard Rock (`HR`). */
    HR: 1 << 4,
    /** Double Time (`DT`). */
    DT: 1 << 5,
    /** Relax (`RX`). */
    RX: 1 << 6,
    /** Half Time (`HT`). */
    HT: 1 << 7,
    /** Nightcore (`NC`). */
    NC: 1 << 8,
    /** Flashlight (`FL`). */
    FL: 1 << 9,
    /** Spun Out (`SO`). */
    SO: 1 << 10,
    /** Autopilot (`AP`). */
    AP: 1 << 11,
    /** ScoreV2 (`SV2`). */
    SV2: 1 << 12,
    /** Classic (`CL`). */
    CL: 1 << 13,
    /** Difficulty Adjust (`DA`). */
    DA: 1 << 14,
    /** Daycore (`DC`). Also sets {@link ModFlag.HT} when resolved. */
    DC: 1 << 15,
    /** Traceable (`TC`). */
    TC: 1 << 16,
    /** Blinds (`BL`). */
    BL: 1 << 17,
    /** Deflate (`DF`). */
    DF: 1 << 18,
    /** Magnetised (`MG`). */
    MG: 1 << 19,
    /** Dual Stages (`DS`, osu!mania). */
    DS: 1 << 20,
    /** Hold Off (`HO`, osu!mania). */
    HO: 1 << 21,
    /** Invert (`IN`, osu!mania). */
    IN: 1 << 22
} as const;
/** Bitmask flag value from {@link ModFlag}. */
export type ModFlag = (typeof ModFlag)[keyof typeof ModFlag]

/**
 * Custom parameter overrides for the Difficulty Adjust (`DA`) mod.
 */
export interface DifficultyAdjustSettings {
    /** Circle Size override (clamped to `[0, 11]` in float32; applies to osu! and catch). */
    readonly cs?: number;
    /** Approach Rate override (clamped to `[-10, 11]` in float32; applies to osu! and catch). */
    readonly ar?: number;
    /** Overall Difficulty override (clamped to `[0, 11]` in float32). */
    readonly od?: number;
    /** HP Drain Rate override (clamped to `[0, 11]` in float32). */
    readonly hp?: number;
    /** Whether to apply Hard Rock-style random horizontal offsets in osu!catch. */
    readonly hardRockOffsets?: boolean;
}

/**
 * Configuration options for the Classic (`CL`) mod.
 */
export interface ClassicSettings {
    /**
     * When `true` (the default for `CL`), slider head judgments do not affect
     * accuracy, matching osu!stable behavior.
     */
    readonly noSliderHeadAccuracy?: boolean;
}

/**
 * Structured specification for a single mod, including optional mod-specific
 * settings for rate mods (`DT`/`NC`/`HT`/`DC`), Difficulty Adjust (`DA`), and
 * Classic (`CL`).
 */
export type ModSpec =
    | {
    /** Speed-up rate mod acronym (`"DT"` or `"NC"`). */
    readonly acronym: "DT" | "NC";
    /** Custom playback speed multiplier (defaults to `1.5`, clamped to `[1.01, 2]`). */
    readonly speedChange?: number;
}
    | {
    /** Slow-down rate mod acronym (`"HT"` or `"DC"`). */
    readonly acronym: "HT" | "DC";
    /** Custom playback speed multiplier (defaults to `0.75`, clamped to `[0.5, 0.99]`). */
    readonly speedChange?: number;
}
    | ({
    /** Difficulty Adjust mod acronym (`"DA"`). */
    readonly acronym: "DA";
} & DifficultyAdjustSettings)
    | ({
    /** Classic mod acronym (`"CL"`). */
    readonly acronym: "CL";
} & ClassicSettings)
    | {
    /** Any mod acronym that does not accept custom settings. */
    readonly acronym: Exclude<ModAcronym, "DT" | "NC" | "HT" | "DC" | "DA" | "CL">;
};

/**
 * Flexible mod input accepted by difficulty and performance APIs:
 * - A legacy osu! API v1 integer bitmask (e.g., `64` for DT, `24` for HDHR)
 * - A concatenated or delimited acronym string (e.g., `"HDDT"`, `"HD,HR"`, `"NM"`)
 * - An array of acronym strings and/or structured {@link ModSpec} objects
 */
export type ModInput =
    | number
    | string
    | readonly (string | ModSpec)[]

/**
 * Validated, normalized representation of an active mod combination for a
 * specific {@link GameMode}.
 */
export interface ResolvedMods {
    /** Game mode the mods were validated and resolved against. */
    readonly mode: GameMode;
    /** Bitwise OR of {@link ModFlag} values for active difficulty/PP-relevant mods. */
    readonly bits: number;
    /** Combined gameplay clock rate multiplier (`1` when no rate mod is active). */
    readonly clockRate: number;
    /** Forced osu!mania key count (`1`–`10`), or `0` if no key-count mod is active. */
    readonly maniaKeys: number;
    /** `true` if Classic (`CL`) is active with slider-head accuracy disabled. */
    readonly classicNoSliderHeadAcc: boolean;
    /** Clamped Difficulty Adjust (`DA`) overrides, if `DA` is active. */
    readonly difficultyAdjust?: DifficultyAdjustSettings;
    /** Canonical list of normalized {@link ModSpec} entries applied. */
    readonly applied: readonly ModSpec[];
}

/**
 * Tests whether a {@link ModFlag} bit (or mask) is active on `mods`.
 *
 * @param mods - Resolved mod set.
 * @param flag - One or more {@link ModFlag} bits to test.
 * @returns `true` if any bit in `flag` is set in `mods.bits`.
 */
export function hasMod(mods: ResolvedMods, flag: number): boolean {
    return (mods.bits & flag) !== 0;
}

/**
 * Parses, validates, and normalizes any {@link ModInput} into a {@link ResolvedMods}
 * object for the target game mode.
 *
 * @param input - Legacy bitmask, acronym string, mod list, or `undefined` for NoMod.
 * @param mode - Target osu! game mode used for mod availability and compatibility checks.
 * @returns Normalized {@link ResolvedMods} instance.
 * @throws {Error} If any mod is unknown, invalid for `mode`, duplicated, or incompatible.
 * @example
 * ```ts
 * const mods = resolveMods(["HD", { acronym: "DT", speedChange: 1.25 }], "osu");
 * ```
 */
export function resolveMods(input: ModInput | undefined, mode: GameMode): ResolvedMods {
    if (input === undefined || input === 0 || input === "") {
        return {
            mode,
            bits: ModFlag.None,
            clockRate: 1,
            maniaKeys: 0,
            classicNoSliderHeadAcc: false,
            applied: []
        };
    }

    // Step 1: Parse the polymorphic input into a flat list of ModSpec objects.
    const specs: ModSpec[] = typeof input === "number"
        ? decodeLegacyBits(input)
        : typeof input === "string"
            ? parseAcronymString(input)
            : normalizeSpecList(input);

    const acronyms = new Array<string>(specs.length);
    for (let i = 0; i < specs.length; i++)
        acronyms[i] = specs[i].acronym;

    // Step 2: Enforce ruleset availability, uniqueness, and mutual-exclusivity rules.
    assertValidModSet(mode, acronyms);

    // Step 3: Accumulate internal bitmask flags, clock rate, and mod-specific settings.
    let bits = 0;
    let clockRate = 1;
    let maniaKeys = 0;
    let classicNoSliderHeadAcc = false;
    let difficultyAdjust: DifficultyAdjustSettings | undefined;
    const applied: ModSpec[] = [];

    for (let i = 0; i < specs.length; i++) {
        const spec = specs[i];

        switch (spec.acronym) {
            case "NF":
                bits |= ModFlag.NF;
                applied.push(spec);
                break;

            case "EZ":
                bits |= ModFlag.EZ;
                applied.push(spec);
                break;

            case "TD":
                bits |= ModFlag.TD;
                applied.push(spec);
                break;

            case "HD":
                bits |= ModFlag.HD;
                applied.push(spec);
                break;

            case "HR":
                bits |= ModFlag.HR;
                applied.push(spec);
                break;

            case "DT": {
                bits |= ModFlag.DT;
                const rate = resolveRate(spec.speedChange ?? 1.5, 1.01, 2);
                clockRate *= rate;
                applied.push(spec.speedChange !== undefined ? {acronym: "DT", speedChange: rate} : {acronym: "DT"});
                break;
            }

            case "NC": {
                bits |= ModFlag.NC;
                const rate = resolveRate(spec.speedChange ?? 1.5, 1.01, 2);
                clockRate *= rate;
                applied.push(spec.speedChange !== undefined ? {acronym: "NC", speedChange: rate} : {acronym: "NC"});
                break;
            }

            case "HT": {
                bits |= ModFlag.HT;
                const rate = resolveRate(spec.speedChange ?? 0.75, 0.5, 0.99);
                clockRate *= rate;
                applied.push(spec.speedChange !== undefined ? {acronym: "HT", speedChange: rate} : {acronym: "HT"});
                break;
            }

            case "DC": {
                // Daycore shares Half Time behavior in difficulty/PP calculations.
                bits |= ModFlag.HT | ModFlag.DC;
                const rate = resolveRate(spec.speedChange ?? 0.75, 0.5, 0.99);
                clockRate *= rate;
                applied.push(spec.speedChange !== undefined ? {acronym: "DC", speedChange: rate} : {acronym: "DC"});
                break;
            }

            case "RX":
                bits |= ModFlag.RX;
                applied.push(spec);
                break;

            case "FL":
                bits |= ModFlag.FL;
                applied.push(spec);
                break;

            case "SO":
                bits |= ModFlag.SO;
                applied.push(spec);
                break;

            case "AP":
                bits |= ModFlag.AP;
                applied.push(spec);
                break;

            case "SV2":
                bits |= ModFlag.SV2;
                applied.push(spec);
                break;

            case "CL":
                bits |= ModFlag.CL;
                // Classic defaults to disabling slider head accuracy (osu!stable behavior).
                classicNoSliderHeadAcc = spec.noSliderHeadAccuracy ?? true;
                applied.push(
                    spec.noSliderHeadAccuracy !== undefined
                        ? {acronym: "CL", noSliderHeadAccuracy: classicNoSliderHeadAcc}
                        : {acronym: "CL"}
                );
                break;

            case "DA": {
                bits |= ModFlag.DA;
                // Float32 clamping matches osu!lazer ModDifficultyAdjust bindable ranges.
                difficultyAdjust = {
                    cs: spec.cs !== undefined ? clamp(Math.fround(spec.cs), 0, 11) : undefined,
                    ar: spec.ar !== undefined ? clamp(Math.fround(spec.ar), mode === "catch" ? 0 : -10, 11) : undefined,
                    od: spec.od !== undefined ? clamp(Math.fround(spec.od), 0, 11) : undefined,
                    hp: spec.hp !== undefined ? clamp(Math.fround(spec.hp), 0, 11) : undefined,
                    hardRockOffsets: spec.hardRockOffsets
                };
                applied.push({acronym: "DA", ...difficultyAdjust});
                break;
            }

            case "TC":
                bits |= ModFlag.TC;
                applied.push(spec);
                break;

            case "BL":
                bits |= ModFlag.BL;
                applied.push(spec);
                break;

            case "DF":
                bits |= ModFlag.DF;
                applied.push(spec);
                break;

            case "MG":
                bits |= ModFlag.MG;
                applied.push(spec);
                break;

            case "DS":
                bits |= ModFlag.DS;
                applied.push(spec);
                break;

            case "HO":
                bits |= ModFlag.HO;
                applied.push(spec);
                break;

            case "IN":
                bits |= ModFlag.IN;
                applied.push(spec);
                break;

            case "1K":
            case "2K":
            case "3K":
            case "4K":
            case "5K":
            case "6K":
            case "7K":
            case "8K":
            case "9K":
            case "10K":
                maniaKeys = Number.parseInt(spec.acronym, 10);
                applied.push(spec);
                break;

            default:
                applied.push(spec);
                break;
        }
    }

    return {
        mode,
        bits,
        clockRate,
        maniaKeys,
        classicNoSliderHeadAcc,
        difficultyAdjust,
        applied
    };
}

/**
 * Keeps a custom playback speed inside the range the game allows for its mod.
 *
 * @param rate - Requested playback speed multiplier.
 * @param min - Slowest speed the mod allows.
 * @param max - Fastest speed the mod allows.
 * @returns Playback speed multiplier in `[min, max]`.
 * @throws {RangeError} If `rate` is `NaN`.
 */
function resolveRate(rate: number, min: number, max: number): number {
    if (Number.isNaN(rate))
        throw new RangeError("speedChange has to be a number.");

    return clamp(rate, min, max);
}

/**
 * Applies difficulty-altering mods (`EZ`, `HR`, `DA`) to base beatmap difficulty
 * parameters using float32 arithmetic matching osu!lazer's `BeatmapDifficulty`.
 *
 * @param base - Unmodified beatmap difficulty parameters.
 * @param mods - Resolved mods to apply.
 * @returns New {@link DifficultyParams} with mod adjustments applied.
 */
export function applyDifficultyMods(base: DifficultyParams, mods: ResolvedMods): DifficultyParams {
    let hp = Math.fround(base.hp);
    let cs = Math.fround(base.cs);
    let od = Math.fround(base.od);
    let ar = Math.fround(base.ar);
    let sliderMultiplier = base.sliderMultiplier;
    const sliderTickRate = base.sliderTickRate;

    if ((mods.bits & ModFlag.EZ) !== 0) {
        hp = Math.fround(hp * EZ_RATIO);
        cs = Math.fround(cs * EZ_RATIO);
        ar = Math.fround(ar * EZ_RATIO);

        // In osu!mania, Easy does not halve Overall Difficulty (hit windows are scaled elsewhere).
        if (mods.mode !== "mania")
            od = Math.fround(od * EZ_RATIO);
        if (mods.mode === "taiko")
            sliderMultiplier *= TAIKO_EZ_SV;
    }

    if ((mods.bits & ModFlag.HR) !== 0) {
        hp = Math.fround(Math.min(hp * HR_RATIO, 10));

        if (mods.mode === "osu" || mods.mode === "catch") {
            cs = Math.fround(Math.min(cs * HR_CS_RATIO, 10));
            od = Math.fround(Math.min(od * HR_RATIO, 10));
            ar = Math.fround(Math.min(ar * HR_RATIO, 10));
        } else if (mods.mode === "taiko") {
            od = Math.fround(Math.min(od * HR_RATIO, 10));
            sliderMultiplier *= TAIKO_HR_SV;
        }
    }

    if ((mods.bits & ModFlag.DA) !== 0 && mods.difficultyAdjust !== undefined) {
        const da = mods.difficultyAdjust;

        if (da.hp !== undefined)
            hp = da.hp;
        if (da.od !== undefined)
            od = da.od;
        if (da.cs !== undefined && (mods.mode === "osu" || mods.mode === "catch"))
            cs = da.cs;
        if (da.ar !== undefined && (mods.mode === "osu" || mods.mode === "catch"))
            ar = da.ar;
    }

    return {hp, cs, od, ar, sliderMultiplier, sliderTickRate};
}

/**
 * Flattens a mixed list of acronym strings and {@link ModSpec} objects into
 * uppercase {@link ModSpec} entries.
 */
function normalizeSpecList(list: readonly (string | ModSpec)[]): ModSpec[] {
    const out: ModSpec[] = [];

    for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (typeof item === "string") {
            const parsed = parseAcronymString(item);

            for (let j = 0; j < parsed.length; j++)
                out.push(parsed[j]);
        } else
            out.push({...item, acronym: item.acronym.toUpperCase()} as ModSpec);
    }

    return out;
}

/**
 * Tokenizes a concatenated or delimited mod string (e.g. `"HDDT"`, `"HD+HR"`,
 * `"SV2"`) into individual {@link ModSpec} entries.
 */
function parseAcronymString(raw: string): ModSpec[] {
    const cleaned = raw.trim().toUpperCase().replace(/[\s,+_-]+/g, "");
    if (cleaned.length === 0 || cleaned === "NM" || cleaned === "NONE")
        return [];

    const out: ModSpec[] = [];
    let i = 0;

    while (i < cleaned.length) {
        // Check 3-character acronyms before falling back to standard 2-character tokens.
        if (cleaned.startsWith("SV2", i) || cleaned.startsWith("10K", i)) {
            out.push({acronym: cleaned.slice(i, i + 3) as ModAcronym} as ModSpec);
            i += 3;
            continue;
        }

        if (i + 2 <= cleaned.length) {
            const token = cleaned.slice(i, i + 2) as ModAcronym;

            out.push({acronym: token} as ModSpec);
            i += 2;
            continue;
        }

        throw new Error(`Invalid mod acronym sequence: "${raw}"`);
    }

    return out;
}

/**
 * Decodes an osu!stable / API v1 legacy integer mod bitmask into {@link ModSpec}
 * entries, resolving composite legacy bits (PF over SD, NC over DT, CN over AT).
 */
function decodeLegacyBits(mask: number): ModSpec[] {
    if (!Number.isInteger(mask) || mask < 0 || mask > 0x7fffffff)
        throw new RangeError(`Invalid legacy mod bitmask: ${mask}`);

    const out: ModSpec[] = [];
    if ((mask & 1) !== 0)
        out.push({acronym: "NF"});
    if ((mask & 2) !== 0)
        out.push({acronym: "EZ"});
    if ((mask & 4) !== 0)
        out.push({acronym: "TD"});
    if ((mask & 8) !== 0)
        out.push({acronym: "HD"});
    if ((mask & 16) !== 0)
        out.push({acronym: "HR"});

    // Legacy bitmasks set both PF+SD, NC+DT, and CN+AT simultaneously; emit only the higher mod.
    if ((mask & 16384) !== 0)
        out.push({acronym: "PF"});
    else if ((mask & 32) !== 0)
        out.push({acronym: "SD"});

    if ((mask & 512) !== 0)
        out.push({acronym: "NC"});
    else if ((mask & 64) !== 0)
        out.push({acronym: "DT"});

    if ((mask & 128) !== 0)
        out.push({acronym: "RX"});
    if ((mask & 256) !== 0)
        out.push({acronym: "HT"});
    if ((mask & 1024) !== 0)
        out.push({acronym: "FL"});

    if ((mask & 4194304) !== 0)
        out.push({acronym: "CN"});
    else if ((mask & 2048) !== 0)
        out.push({acronym: "AT"});

    if ((mask & 4096) !== 0)
        out.push({acronym: "SO"});
    if ((mask & 8192) !== 0)
        out.push({acronym: "AP"});

    if ((mask & 1048576) !== 0)
        out.push({acronym: "FI"});
    if ((mask & 2097152) !== 0)
        out.push({acronym: "RD"});
    if ((mask & 8388608) !== 0)
        out.push({acronym: "TP"});
    if ((mask & 33554432) !== 0)
        out.push({acronym: "DS"});
    if ((mask & 1073741824) !== 0)
        out.push({acronym: "MR"});

    // Mania key-count legacy flags are non-contiguous and mutually exclusive.
    if ((mask & 67108864) !== 0)
        out.push({acronym: "1K"});
    if ((mask & 268435456) !== 0)
        out.push({acronym: "2K"});
    if ((mask & 134217728) !== 0)
        out.push({acronym: "3K"});
    if ((mask & 32768) !== 0)
        out.push({acronym: "4K"});
    if ((mask & 65536) !== 0)
        out.push({acronym: "5K"});
    if ((mask & 131072) !== 0)
        out.push({acronym: "6K"});
    if ((mask & 262144) !== 0)
        out.push({acronym: "7K"});
    if ((mask & 524288) !== 0)
        out.push({acronym: "8K"});
    if ((mask & 16777216) !== 0)
        out.push({acronym: "9K"});

    if ((mask & 536870912) !== 0)
        out.push({acronym: "SV2"});

    return out;
}
