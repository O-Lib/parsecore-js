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

import {RulesetInfo} from "./Ruleset/RulesetInfo";
import {Catch} from "./RulesetCatch/Catch";
import {Mania} from "./RulesetMania/Mania";
import {Osu} from "./RulesetOsu/Osu";
import {Taiko} from "./RulesetTaiko/Taiko";

// DO NOT TOUCH IT
RulesetInfo.register(Osu, Taiko, Catch, Mania);

export {Beatmap} from "./Parse/Beatmap.ts";
export {BeatmapDecoder} from "./Parse/Decoder.ts";
export {BeatmapEncoder} from "./Parse/Encoder.ts";
export {BeatmapDifficulty} from "./Parse/Sections/BeatmapDifficulty.ts";
export {DifficultyAttributes, PerformanceAttributes} from "./Ruleset/Difficulty/Attributes.ts";
export {Mod} from "./Ruleset/Mods/Mod.ts";
export {ModScoreV2} from "./Ruleset/Mods/ModScoreV2.ts";
export {HitResult} from "./Ruleset/Score/HitResult.ts";
export {ScoreInfo} from "./Ruleset/Score/ScoreInfo.ts";
export {WorkingBeatmap} from "./Ruleset/WorkingBeatmap.ts";

export {CatchDifficultyCalculator, CatchPerformanceCalculator} from "./RulesetCatch/Difficulty/Calculators.ts";
export {CatchDifficultyAttributes, CatchPerformanceAttributes} from "./RulesetCatch/Difficulty/CatchAttributes.ts";
//osu!catch Mods
export {CatchModClassic} from "./RulesetCatch/Mods/CatchModClassic.ts";
export {CatchModDaycore} from "./RulesetCatch/Mods/CatchModDaycore.ts";
export {CatchModDifficultyAdjust} from "./RulesetCatch/Mods/CatchModDifficultyAdjust.ts";
export {CatchModDoubleTime} from "./RulesetCatch/Mods/CatchModDoubleTime.ts";
export {CatchModEasy} from "./RulesetCatch/Mods/CatchModEasy.ts";
export {CatchModFlashlight} from "./RulesetCatch/Mods/CatchModFlashlight.ts";
export {CatchModHalfTime} from "./RulesetCatch/Mods/CatchModHalfTime.ts";
export {CatchModHardRock} from "./RulesetCatch/Mods/CatchModHardRock.ts";
export {CatchModHidden} from "./RulesetCatch/Mods/CatchModHidden.ts";
export {CatchModNightcore} from "./RulesetCatch/Mods/CatchModNightcore.ts";
export {CatchModNoFail} from "./RulesetCatch/Mods/CatchModNoFail.ts";
export {CatchModRelax} from "./RulesetCatch/Mods/CatchModRelax.ts";

export {ManiaBeatmap} from "./RulesetMania/Beatmaps.ts";
export {ManiaDifficultyCalculator, ManiaPerformanceCalculator} from "./RulesetMania/Difficulty/Calculators.ts";
export {ManiaDifficultyAttributes, ManiaPerformanceAttributes} from "./RulesetMania/Difficulty/ManiaAttributes.ts";
// osu!mania mods
export {
    ManiaModKey,
    ManiaModKey1,
    ManiaModKey2,
    ManiaModKey3,
    ManiaModKey4,
    ManiaModKey5,
    ManiaModKey6,
    ManiaModKey7,
    ManiaModKey8,
    ManiaModKey9,
    ManiaModKey10
} from "./RulesetMania/Mods/ManiaKeyMods.ts";
export {ManiaModClassic} from "./RulesetMania/Mods/ManiaModClassic.ts";
export {ManiaModDaycore} from "./RulesetMania/Mods/ManiaModDaycore.ts";
export {ManiaModDifficultyAdjust} from "./RulesetMania/Mods/ManiaModDifficultyAdjust.ts";
export {ManiaModDoubleTime} from "./RulesetMania/Mods/ManiaModDoubleTime.ts";
export {ManiaModDualStages} from "./RulesetMania/Mods/ManiaModDualStages.ts";
export {ManiaModEasy} from "./RulesetMania/Mods/ManiaModEasy.ts";
export {ManiaModHalfTime} from "./RulesetMania/Mods/ManiaModHalfTime.ts";
export {ManiaModHardRock} from "./RulesetMania/Mods/ManiaModHardRock.ts";
export {ManiaModNightcore} from "./RulesetMania/Mods/ManiaModNightcore.ts";
export {ManiaModNoFail} from "./RulesetMania/Mods/ManiaModNoFail.ts";
export {ManiaModScoreV2} from "./RulesetMania/Mods/ManiaModScoreV2.ts";

export {OsuDifficultyCalculator, OsuPerformanceCalculator} from "./RulesetOsu/Difficulty/Calculators.ts";
export {OsuDifficultyAttributes, OsuPerformanceAttributes} from "./RulesetOsu/Difficulty/OsuAttributes.ts";
// osu! Mods
export {OsuModAutopilot} from "./RulesetOsu/Mods/OsuModAutopilot.ts";
export {OsuModBlinds} from "./RulesetOsu/Mods/OsuModBlinds.ts";
export {OsuModClassic} from "./RulesetOsu/Mods/OsuModClassic.ts";
export {OsuModDaycore} from "./RulesetOsu/Mods/OsuModDaycore.ts";
export {OsuModDeflate} from "./RulesetOsu/Mods/OsuModDeflate.ts";
export {OsuModDifficultyAdjust} from "./RulesetOsu/Mods/OsuModDifficultyAdjust.ts";
export {OsuModDoubleTime} from "./RulesetOsu/Mods/OsuModDoubleTime.ts";
export {OsuModEasy} from "./RulesetOsu/Mods/OsuModEasy.ts";
export {OsuModFlashlight} from "./RulesetOsu/Mods/OsuModFlashlight.ts";
export {OsuModHalfTime} from "./RulesetOsu/Mods/OsuModHalfTime.ts";
export {OsuModHardRock} from "./RulesetOsu/Mods/OsuModHardRock.ts";
export {OsuModHidden} from "./RulesetOsu/Mods/OsuModHidden.ts";
export {OsuModMagnetised} from "./RulesetOsu/Mods/OsuModMagnetised.ts";
export {OsuModNightcore} from "./RulesetOsu/Mods/OsuModNightcore.ts";
export {OsuModNoFail} from "./RulesetOsu/Mods/OsuModNoFail.ts";
export {OsuModRelax} from "./RulesetOsu/Mods/OsuModRelax.ts";
export {OsuModSpunOut} from "./RulesetOsu/Mods/OsuModSpunOut.ts";
export {OsuModTouchDevice} from "./RulesetOsu/Mods/OsuModTouchDevice.ts";
export {OsuModTraceable} from "./RulesetOsu/Mods/OsuModTraceable.ts";

export {TaikoDifficultyCalculator, TaikoPerformanceCalculator} from "./RulesetTaiko/Difficulty/Calculators.ts";
export {TaikoDifficultyAttributes, TaikoPerformanceAttributes} from "./RulesetTaiko/Difficulty/TaikoAttributes.ts";
//osu!taiko Mods
export {TaikoModClassic} from "./RulesetTaiko/Mods/TaikoModClassic.ts";
export {TaikoModDaycore} from "./RulesetTaiko/Mods/TaikoModDaycore.ts";
export {TaikoModDifficultyAdjust} from "./RulesetTaiko/Mods/TaikoModDifficultyAdjust.ts";
export {TaikoModDoubleTime} from "./RulesetTaiko/Mods/TaikoModDoubleTime.ts";
export {TaikoModEasy} from "./RulesetTaiko/Mods/TaikoModEasy.ts";
export {TaikoModFlashlight} from "./RulesetTaiko/Mods/TaikoModFlashlight.ts";
export {TaikoModHalfTime} from "./RulesetTaiko/Mods/TaikoModHalfTime.ts";
export {TaikoModHardRock} from "./RulesetTaiko/Mods/TaikoModHardRock.ts";
export {TaikoModHidden} from "./RulesetTaiko/Mods/TaikoModHidden.ts";
export {TaikoModNightcore} from "./RulesetTaiko/Mods/TaikoModNightcore.ts";
export {TaikoModNoFail} from "./RulesetTaiko/Mods/TaikoModNoFail.ts";
export {TaikoModRelax} from "./RulesetTaiko/Mods/TaikoModRelax.ts";