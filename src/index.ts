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

/**
 * Public entrypoint for `parsecore-js` — an osu! beatmap parser, encoder, and
 * difficulty/performance calculator with osu! C# parity across all four game modes
 * (`osu`, `taiko`, `catch`, and `mania`).
 *
 * @packageDocumentation
 */

export {Beatmap, type BeatmapInput, type BeatmapSource} from "./api/beatmap";
export {Difficulty, type DifficultyOptions} from "./api/difficulty";
export {Performance} from "./api/performance";
export type {
    ClassicSettings,
    DifficultyAdjustSettings,
    ModAcronym,
    ModFlag,
    ModInput,
    ModSpec,
    ResolvedMods,
} from "./core/mods";
export {
    type AudioSample,
    type BeatmapData,
    type BreakSpan,
    type CircleObject,
    type ColorPalette,
    type ColorRGBA,
    CountdownMode,
    type CurveAnchor,
    CurveType,
    type DifficultyParams,
    type EditorConfig,
    type GameMode,
    type HoldObject,
    type MapMetadata,
    type MapObject,
    type MapObjectBase,
    type ParseDetail,
    type PlaybackConfig,
    type SampleZone,
    type SliderObject,
    SoundFlag,
    type SpinnerObject,
    type TimingTable
} from "./core/types";
export type {
    CatchGradualDifficulty,
    CatchGradualPerformance,
} from "./modes/catch/gradual";
export type {
    CatchDifficultyAttributes,
    CatchPerformanceAttributes,
    CatchScoreInput,
    CatchStrains
} from "./modes/catch/types";
export type {
    ManiaGradualDifficulty,
    ManiaGradualPerformance
} from "./modes/mania/gradual";
export type {
    ManiaDifficultyAttributes,
    ManiaPerformanceAttributes,
    ManiaScoreInput,
    ManiaStrains
} from "./modes/mania/types";
export type {
    OsuGradualDifficulty,
    OsuGradualPerformance
} from "./modes/osu/gradual";
export type {
    OsuDifficultyAttributes,
    OsuPerformanceAttributes,
    OsuScoreInput,
    OsuStrains
} from "./modes/osu/types";
export type {
    TaikoGradualDifficulty,
    TaikoGradualPerformance
} from "./modes/taiko/gradual";
export type {
    TaikoDifficultyAttributes,
    TaikoPerformanceAttributes,
    TaikoScoreInput,
    TaikoStrains
} from "./modes/taiko/types";
export type {
    DifficultyAttributes,
    GradualDifficulty,
    GradualPerformance,
    PerformanceAttributes,
    ScoreInput,
    Strains
} from "./pipeline/dispatch";