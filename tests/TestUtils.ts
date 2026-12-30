import {readdirSync, readFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import type {
    Beatmap,
    CatchScoreInput,
    ManiaScoreInput,
    ModInput,
    OsuScoreInput,
    ParseDetail,
    TaikoScoreInput
} from "../src";
import {readBeatmapFileSync} from "../src/node";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BEATMAPS_DIR = resolve(__dirname, "..", "beatmaps");
const GOLDEN_PATH = resolve(__dirname, "fixtures", "osu-cs-golden.json");

let cachedFiles: string[] | undefined;
let cachedGolden: OsuCsGoldenFixture | undefined;
const cachedBeatmaps = new Map<string, Beatmap>();

interface ApproxOptions {
    rel?: number;
    abs?: number;
}

interface OsuGoldenCase {
    readonly map: string;
    readonly label: string;
    readonly mods: ModInput;
    readonly score?: OsuScoreInput;
    readonly difficulty: {
        readonly starRating: number;
        readonly maxCombo: number;
        readonly aimDifficulty: number;
        readonly aimDifficultSliderCount: number;
        readonly speedDifficulty: number;
        readonly speedNoteCount: number;
        readonly flashlightDifficulty?: number;
        readonly readingDifficulty: number;
        readonly sliderFactor: number;
        readonly aimTopWeightedSliderFactor: number;
        readonly speedTopWeightedSliderFactor: number;
        readonly aimDifficultStrainCount: number;
        readonly speedDifficultStrainCount: number;
        readonly readingDifficultNoteCount: number;
        readonly nestedScorePerObject: number;
        readonly legacyScoreBaseMultiplier: number;
        readonly maximumLegacyComboScore: number;
    };
    readonly performance: {
        readonly pp: number;
        readonly aim: number;
        readonly speed: number;
        readonly accuracy: number;
        readonly flashlight: number;
        readonly reading: number;
        readonly effectiveMissCount: number;
        readonly speedDeviation?: number;
        readonly comboBasedEstimatedMissCount: number;
        readonly scoreBasedEstimatedMissCount?: number;
        readonly aimEstimatedSliderBreaks: number;
        readonly speedEstimatedSliderBreaks: number;
    };
}

interface TaikoGoldenCase {
    readonly map: string;
    readonly label: string;
    readonly mods: ModInput;
    readonly score?: TaikoScoreInput;
    readonly difficulty: {
        readonly starRating: number;
        readonly maxCombo: number;
        readonly mechanicalDifficulty: number;
        readonly rhythmDifficulty: number;
        readonly readingDifficulty: number;
        readonly colourDifficulty: number;
        readonly staminaDifficulty: number;
        readonly monoStaminaFactor: number;
        readonly consistencyFactor: number;
        readonly staminaTopStrains: number;
    };
    readonly performance: {
        readonly pp: number;
        readonly difficulty: number;
        readonly accuracy: number;
        readonly estimatedUnstableRate?: number;
    };
}

interface CatchGoldenCase {
    readonly map: string;
    readonly label: string;
    readonly mods: ModInput;
    readonly score?: CatchScoreInput;
    readonly difficulty: {
        readonly starRating: number;
        readonly maxCombo: number;
        readonly fruitCount: number;
        readonly dropletCount: number;
        readonly tinyDropletCount: number;
    };
    readonly performance: {
        readonly pp: number;
    };
}

interface ManiaGoldenCase {
    readonly map: string;
    readonly label: string;
    readonly mods: ModInput;
    readonly score?: ManiaScoreInput;
    readonly difficulty: {
        readonly starRating: number;
        readonly maxCombo: number;
        readonly totalColumns: number;
        readonly noteCount: number;
        readonly holdCount: number;
    };
    readonly performance: {
        readonly pp: number;
        readonly difficulty: number;
    };
}

interface OsuCsGoldenFixture {
    readonly osuBuild: string;
    readonly osu: readonly OsuGoldenCase[];
    readonly taiko: readonly TaikoGoldenCase[];
    readonly catch: readonly CatchGoldenCase[];
    readonly mania: readonly ManiaGoldenCase[];
}

export function beatmapFiles(): string[] {
    cachedFiles ??= readdirSync(BEATMAPS_DIR)
        .filter(f => f.endsWith(".osu"))
        .sort()
        .map(f => join(BEATMAPS_DIR, f));

    return cachedFiles;
}

export function beatmapPath(name: string): string {
    return join(BEATMAPS_DIR, name);
}

export function loadBeatmap(name: string, detail: ParseDetail = "fast"): Beatmap {
    const key = `${detail}:${name}`;
    let map = cachedBeatmaps.get(key);
    if (map === undefined) {
        map = readBeatmapFileSync(beatmapPath(name), detail);
        cachedBeatmaps.set(key, map);
    }

    return map;
}

export function loadGolden(): OsuCsGoldenFixture {
    cachedGolden ??= JSON.parse(readFileSync(GOLDEN_PATH, "utf-8")) as OsuCsGoldenFixture;
    return cachedGolden;
}

export function approximate(expected: number, options?: ApproxOptions) {
    const rel = options?.rel ?? (options?.abs !== undefined ? 0 : 1e-12);
    const abs = options?.abs ?? (options?.rel !== undefined ? 0 : 1e-13);
    const tolerance = Math.max(rel * Math.abs(expected), abs);
    const label = `approximate(${expected} ± ${tolerance})`;

    return {
        asymmetricMatch(received: unknown): boolean {
            return typeof received === "number" && Math.abs(received - expected) <= tolerance;
        },
        toString: () => label,
        toAsymmetricMatcher: () => label
    };
}
