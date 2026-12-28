<div align="center">

![ParseCore-JS](https://i.imgur.com/gpJ6lzr.png)

**A JavaScript library for osu! beatmaps: parsing, mods, star rating and performance points.**

[![NPM Version](https://img.shields.io/npm/v/parsecore-js?style=for-the-badge&color=pink)](https://www.npmjs.com/package/parsecore-js)
[![NPM Downloads](https://img.shields.io/npm/dt/parsecore-js?style=for-the-badge&color=purple)](https://www.npmjs.com/package/parsecore-js)
[![Node.js](https://img.shields.io/node/v/parsecore-js?style=for-the-badge&color=blue)](https://www.npmjs.com/package/parsecore-js)
[![License](https://img.shields.io/github/license/O-Lib/parsecore-js?style=for-the-badge&color=green)](LICENSE)
[![Docs](https://img.shields.io/badge/docs-docusaurus-61dafb?style=for-the-badge&logo=docusaurus)](https://parsercore.js-docs.com)
[![Discord](https://img.shields.io/discord/1499516844711608350?style=for-the-badge&logo=discord&label=discord&color=5865F2)](https://discord.gg/9p7whE7QxQ)

</div>

### Overview

ParseCore-JS reads `.osu` beatmaps, writes them back out, and computes star
ratings and performance points for all four game modes, osu!, taiko, catch and
mania, including converts and the full mod system.

The values it produces are **bit for bit identical** to the ones the game
awards. Not close, not rounded to five decimals: identical, down to the last
bit of the last double. That guarantee is the whole product, and everything
below exists to keep it.

### Features

* **Beatmap parsing.** Every section of the `.osu` format: General, Editor,
  Metadata, Difficulty, Events, Timing Points, Colours and Hit Objects, with
  the control point model the format really uses.
* **Beatmap writing.** A decoded beatmap goes back out as `.osu` text via
  `BeatmapEncoder`.
* **All four game modes,** natively and as converts, including the legacy mania
  pattern generators, key mods from 1K to 10K, and dual stages.
* **Star rating and pp,** with the full attribute breakdown: aim, speed,
  reading, flashlight, slider factors, strain counts.
* **Both scoring eras.** Modern scores with slider tail statistics, and scores
  from the classic client (`legacyTotalScore`), where the recorded total is
  read back for the combo breaks it hides.
* **No runtime dependencies.** Written in TypeScript, ships dual ESM and
  CommonJS bundles with `.d.ts` type definitions, Node.js built-ins only.

### Accuracy

Star rating and pp look like simple arithmetic and are not. JavaScript numbers
are IEEE 754 doubles, yet much of osu!'s geometry runs in single precision,
narrowing at every step rather than at the end, and the game carries a long
tail of behaviour that a clean-room rewrite would quietly get wrong.
ParseCore-JS reproduces it deliberately:

```ts
// The catcher is drawn at twice an object's scale, not the same.
const scale = new Vector2(
    RulesetExtensions.calculateScaleFromCircleSize(difficulty.circleSize) * 2
);

// Two whole millisecond counts less a single-precision grace period, worked
// out at single precision before it widens.
const timeToNext = toF32(
    (toInt(next.startTime) - toInt(current.startTime)) - quarterFrame
);

// Even constants differ at the last bit: Math.SQRT2 is 1.4142135623730951,
// while the reference calculation uses 1.4142135623730950.
export const SQRT2 = 1.4142135623730950;
```

Whole-number exponents multiply out via `pow` instead of calling `Math.pow` or
`**`. Single-precision steps narrow explicitly with `toF32` (`Math.fround`),
integer conversions truncate toward zero with `toInt`, and rounding goes to the
nearest even integer with `roundHalfEven`. Chords are ordered by
`LegacySortHelper.sort`, an unstable depth-limited quicksort matching .NET's
`Array.Sort` rather than JavaScript's stable `Array.prototype.sort`, because
the order decides the result.

### Verification

The test suite exercises 35 bundled beatmaps covering all four modes, converts,
mod combinations, legacy score simulation, and `.osu` round-trip encoding:

| Suite                  | Tests | Scope                                                                     |
|------------------------|-------|---------------------------------------------------------------------------|
| `Parser.test.ts`       | 129   | `.osu` decoding, control points, hit objects, encoder round-trip          |
| `Ruleset.test.ts`      | 40    | Shared ruleset base, `DiffUtils`, skills, mods, `SliderPath`, hit windows |
| `RulesetOsu.test.ts`   | 65    | osu!standard conversion, attributes, legacy score simulation, pp, quirks  |
| `RulesetTaiko.test.ts` | 44    | osu!taiko conversion, preprocessing, skills, attributes, pp               |
| `RulesetCatch.test.ts` | 45    | osu!catch conversion, processor, hyperdash, movement, attributes, pp      |
| `RulesetMania.test.ts` | 68    | osu!mania conversion, key mods, hit windows, attributes, pp               |
| `Utils.test.ts`        | 18    | `LegacyRandom`, `PathApproximator`, single-precision helpers              |

409 passing tests in total.

### Installation

```bash
npm install parsecore-js
```

With [pnpm](https://pnpm.io/) or [Bun](https://bun.sh/):

```bash
pnpm add parsecore-js
# or
bun add parsecore-js
```

Requires Node.js 18 or newer. Supports both ESM (`import`) and CommonJS (`require`) with full TypeScript types included.

### Usage

A beatmap is decoded once, wrapped in a `WorkingBeatmap`, then rated in any
ruleset with any combination of mods.

#### Reading a beatmap

```ts
import {BeatmapDecoder} from "parsecore-js";

const beatmap = await BeatmapDecoder.fromPath("map.osu");
// Or synchronously from an in-memory string:
// const beatmap = BeatmapDecoder.fromText(osuText);

console.log(
    beatmap.beatmapInfo.metadata.title,
    "-",
    beatmap.beatmapInfo.difficultyName
);
console.log(beatmap.difficulty.approachRate, beatmap.difficulty.circleSize);

for (const hitObject of beatmap.hitObjects.slice(0, 5)) {
    console.log(hitObject.constructor.name, hitObject.startTime);
}
```

#### Star rating and pp

```ts
import {
    BeatmapDecoder,
    HitResult,
    OsuDifficultyCalculator,
    OsuModDoubleTime,
    OsuModHidden,
    OsuPerformanceCalculator,
    type OsuPerformanceAttributes,
    ScoreInfo,
    WorkingBeatmap
} from "parsecore-js";

const decoded = await BeatmapDecoder.fromPath("map.osu");
const mods = [new OsuModHidden(), new OsuModDoubleTime()];

const workingBeatmap = new WorkingBeatmap(decoded);
const attributes = new OsuDifficultyCalculator(workingBeatmap).calculate(mods);

console.log(attributes.starRating);
console.log(attributes.maxCombo);

const score = new ScoreInfo(
    decoded.beatmapInfo,
    mods,
    attributes.maxCombo,
    1,
    undefined,
    new Map([
        [
            HitResult.Great,
            attributes.hitCircleCount +
            attributes.sliderCount +
            attributes.spinnerCount
        ],
        [HitResult.SliderTailHit, attributes.sliderCount]
    ])
);

const performance = new OsuPerformanceCalculator().calculate(
    score, attributes
) as OsuPerformanceAttributes;

console.log(
    performance.pp,
    performance.aim,
    performance.speed,
    performance.accuracy
);
```

Swap `Osu` for `Taiko`, `Catch` or `Mania` to rate the same beatmap as a
convert. Each calculator handles conversion automatically, or you can inspect
the converted beatmap directly by passing the target ruleset ID (`0` osu!,
`1` taiko, `2` catch, `3` mania):

```ts
import {
    ManiaBeatmap
    ManiaDifficultyCalculator,
    ManiaModKey4,
    WorkingBeatmap
} from "parsecore-js";

const mods = [new ManiaModKey4()];
const workingBeatmap = new WorkingBeatmap(decoded);

const playableBeatmap = workingBeatmap.getPlayableBeatmap(
    mods, 3
) as ManiaBeatmap;

const attributes = new ManiaDifficultyCalculator(workingBeatmap).calculate(mods);

console.log(playableBeatmap.totalColumns);
console.log(attributes.starRating);
```

#### Writing a beatmap back out

```ts
import {writeFile} from "node:fs/promises";
import {BeatmapEncoder} from "parsecore-js";

const text = new BeatmapEncoder(decoded).encodeToString();
await writeFile("out.osu", text, "utf-8");
```

#### Reading a classic score

A score from the classic client records a total but never says where the combo
broke, and a slider break costs combo without leaving a miss behind. Give
ParseCore-JS the `legacyTotalScore` and it works the breaks out:

```ts
import {HitResult, OsuModClassic, ScoreInfo} from "parsecore-js";

const score = new ScoreInfo(
    decoded.beatmapInfo,
    [new OsuModClassic()],
    219,
    0.9948453608247423,
    884865,
    new Map([
        [HitResult.Great, 193],
        [HitResult.Miss, 1]
    ])
);
```

### Scope

ParseCore-JS answers what a beatmap and a score are worth. Gameplay, rendering,
skinning, editing, storyboards and anything online are out of scope: none of
them change a number.

### Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md)
first; it explains the one rule that matters here, which is that a change must
not move a value the library already gets right. To report a security issue,
see [SECURITY.md](SECURITY.md).

### Documentation

Guides and the API reference live at
[parsecore.js-docs.com](https://parsercore.js-docs.com).

### Licence

MIT. See [LICENSE](LICENSE).

Beatmaps under `beatmaps/` belong to their respective mappers and are included
only so the test suite has something real to check against.

### Contributors

Thanks to everyone who has contributed to ParseCore-JS. This list is maintained
automatically by the ParseCore Bot.

<!-- contributors:start -->
<table>
  <tr>
    <td align="center"><a href="https://github.com/DevilPedrow"><img src="https://avatars.githubusercontent.com/u/60827710?v=4?s=100" width="80" height="80" alt="DevilPedrow" /><br /><sub><b>DevilPedrow</b></sub></a></td>
    <td align="center"><a href="https://github.com/Error44s"><img src="https://avatars.githubusercontent.com/u/75933735?v=4?s=100" width="80" height="80" alt="Error44s" /><br /><sub><b>Error44s</b></sub></a></td>
  </tr>
</table>
<!-- contributors:end -->

<div align="center">

<img src="https://raw.githubusercontent.com/catppuccin/catppuccin/main/assets/footers/gray0_ctp_on_line.svg?sanitize=true" />

<code>&copy; 2026 <a href="https://github.com/O-Lib">O!Lib Team</a></code>

</div>
