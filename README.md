<div align="center">

![ParseCore-JS](https://i.imgur.com/gpJ6lzr.png)

**A JavaScript library for osu! beatmaps: parsing, mods, star rating and performance points.**

[![NPM Version](https://img.shields.io/npm/v/parsecore-js?style=for-the-badge&color=pink)](https://www.npmjs.com/package/parsecore-js)
[![Node.js](https://img.shields.io/node/v/parsecore-js?style=for-the-badge&color=blue)](https://nodejs.org)
[![License](https://img.shields.io/github/license/O-Lib/parsecore-js?style=for-the-badge&color=green)](https://github.com/O-Lib/parsecore-js/blob/master/LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/O-Lib/parsecore-js/ci.yml?branch=master&style=for-the-badge&logo=githubactions&logoColor=white&label=tests)](https://github.com/O-Lib/parsecore-js/actions/workflows/ci.yml)
[![Discord](https://img.shields.io/discord/1499516844711608350?style=for-the-badge&logo=discord&label=discord&color=5865F2)](https://discord.gg/9p7whE7QxQ)

</div>

### Overview

ParseCore-JS reads and writes `.osu` beatmaps and calculates star ratings and performance points for all four game
modes: osu!, taiko, catch and mania, including converts.

It calculates with the same formulas as the game, step by step. In our comparison with osu! itself, every star rating and
every pp value was the same [to at least ten decimal places](#accuracy).

ParseCore is also available for [Python](https://github.com/O-Lib/parsecore) and
[Rust](https://github.com/O-Lib/parsecore-rust).

### Features

* Get the stars and pp of a map, along with the parts they're made of, like aim, speed and reading.
* Rate a map made for osu! in taiko, catch or mania, also with 1 to 10 keys and dual stages.
* Rate old and new scores. For scores from before lazer, ParseCore-JS uses the points to work out how often the combo
  broke.
* Read a map, change it and save it as `.osu` again. Broken lines in a file are skipped.
* Use it from TypeScript or JavaScript, with `import` or `require`. The types are included, and there are no dependencies.

### Installation

ParseCore-JS needs Node.js 22 or newer.

```bash
npm install parsecore-js
```

### Quick start

```ts
import {
    BeatmapDecoder,
    HitResult,
    type OsuDifficultyAttributes,
    OsuDifficultyCalculator,
    OsuModDoubleTime,
    OsuModHidden,
    OsuPerformanceCalculator,
    ScoreInfo,
    WorkingBeatmap
} from "parsecore-js";

const beatmap = await BeatmapDecoder.fromPath("map.osu");
const mods = [new OsuModHidden(), new OsuModDoubleTime()];

const calculator = new OsuDifficultyCalculator(new WorkingBeatmap(beatmap));
const difficulty = calculator.calculate(mods) as OsuDifficultyAttributes;
console.log(`${difficulty.starRating} stars, ${difficulty.maxCombo}x`);

const objects = difficulty.hitCircleCount + difficulty.sliderCount + difficulty.spinnerCount;
const perfect = new ScoreInfo(
    beatmap.beatmapInfo,
    mods,
    difficulty.maxCombo,
    1, // accuracy, from 0 to 1
    undefined, // points, only for scores from before lazer
    new Map([
        [HitResult.Great, objects],
        [HitResult.SliderTailHit, difficulty.sliderCount]
    ])
);

const performance = new OsuPerformanceCalculator().calculate(perfect, difficulty);
console.log(`${performance.pp} pp for a perfect play`);
```

The examples are in TypeScript. In plain JavaScript, leave out the `type` imports and the `as ...` parts.

You can keep `difficulty` and use it for as many scores as you like, as long as the map and the mods stay the same. If you
already have the file as text, use `BeatmapDecoder.fromText(text)`.

#### Converting to other modes

Swap `Osu` in the names for `Taiko`, `Catch` or `Mania` to rate the same map as a convert. The calculators convert it
for you. Like in the game, this is meant for maps that were made for osu!.

To look at the converted map itself, call `getPlayableBeatmap` with the number of the mode: `0` is osu!, `1` taiko, `2`
catch and `3` mania.

```ts
import {
    BeatmapDecoder,
    type ManiaBeatmap,
    ManiaDifficultyCalculator,
    ManiaModKey4,
    WorkingBeatmap
} from "parsecore-js";

const beatmap = await BeatmapDecoder.fromPath("map.osu");
const mods = [new ManiaModKey4()];
const workingBeatmap = new WorkingBeatmap(beatmap);

const converted = workingBeatmap.getPlayableBeatmap(mods, 3) as ManiaBeatmap;
console.log(`${converted.totalColumns} columns`);

const difficulty = new ManiaDifficultyCalculator(workingBeatmap).calculate(mods);
console.log(`${difficulty.starRating} stars`);
```

Each mode counts its hits under different names in `HitResult`:

| Mode | What goes into the score |
|---|---|
| osu! | `Great`, `Ok`, `Meh`, `Miss`, and in lazer also `SliderTailHit`, `LargeTickHit` and `LargeTickMiss` |
| taiko | `Great`, `Ok`, `Miss` |
| catch | `Great` for fruits, `LargeTickHit` for drops, `SmallTickHit` and `SmallTickMiss` for tiny drops, `Miss` |
| mania | `Perfect`, `Great`, `Good`, `Ok`, `Meh`, `Miss` |

#### Mods

Every mode has its own mods, and you can change their settings before you use them:

```ts
import {BeatmapDecoder, OsuModDifficultyAdjust, OsuModDoubleTime} from "parsecore-js";

const beatmap = await BeatmapDecoder.fromPath("map.osu");

const faster = new OsuModDoubleTime();
faster.speedChange = 1.3;

const adjusted = new OsuModDifficultyAdjust(beatmap.difficulty);
adjusted.approachRate = 9.5;

const mods = [faster, adjusted];
```

#### Scores from before lazer

Add the Classic mod and, if you know them, the points of the score. A dropped slider breaks the combo without counting as a
miss, and the points help to find out how often that happened.

```ts
import {
    BeatmapDecoder,
    HitResult,
    OsuDifficultyCalculator,
    OsuModClassic,
    OsuPerformanceCalculator,
    ScoreInfo,
    WorkingBeatmap
} from "parsecore-js";

const beatmap = await BeatmapDecoder.fromPath("map.osu");
const mods = [new OsuModClassic()];
const difficulty = new OsuDifficultyCalculator(new WorkingBeatmap(beatmap)).calculate(mods);

const score = new ScoreInfo(
    beatmap.beatmapInfo,
    mods,
    219, // highest combo
    0.9948453608247423, // accuracy
    884865, // points
    new Map([
        [HitResult.Great, 193],
        [HitResult.Miss, 1]
    ])
);
console.log(new OsuPerformanceCalculator().calculate(score, difficulty).pp);
```

#### Maps

```ts
import {writeFile} from "node:fs/promises";
import {BeatmapDecoder, BeatmapEncoder, type ManiaBeatmap, ManiaModKey4, WorkingBeatmap} from "parsecore-js";

const beatmap = await BeatmapDecoder.fromPath("map.osu");
const {metadata, difficultyName} = beatmap.beatmapInfo;
console.log(`${metadata.artist} - ${metadata.title} [${difficultyName}]`);

// The notes as they are played, here in mania (3) with four columns. osu! is 0, taiko 1 and catch 2.
const mania = new WorkingBeatmap(beatmap).getPlayableBeatmap([new ManiaModKey4()], 3) as ManiaBeatmap;
console.log(`${mania.hitObjects.length} notes in ${mania.totalColumns} columns`);

beatmap.difficulty.approachRate = 9;
await writeFile("easier.osu", new BeatmapEncoder(beatmap).encodeToString());
```

Saving a very old map can change its stars a little. That happened with 2 of our 35 test maps, by 0.001 stars at most.

If strangers can send you maps, please read [how to rate them safely](https://github.com/O-Lib/parsecore-js/blob/master/SECURITY.md#maps-from-strangers) first.

### Accuracy

We compared ParseCore-JS with the game itself, osu! 2026.1204.0, without any rounding:

| | Compared | Exactly the same | Largest difference |
|---|---|---|---|
| the 35 maps in this repository, with all kinds of mods | 9,724 values | 95.6% | 0.000000000002 |
| random maps, with all kinds of mods | 581,967 values | 97.9% | 0.000000000007 |

The values are the stars, the pp and all their parts, for perfect plays and for ones with misses.

The remaining differences come from JavaScript. `Math.exp`, `Math.log` and `Math.sin` sometimes round the last digit
differently than the functions the game uses. If you need every last digit, use
[ParseCore for Rust](https://github.com/O-Lib/parsecore-rust).

### Speed

Reading a map from our tests and calculating its stars usually takes 3 to 8 ms, depending on the mode. The slowest one took
about a third of a second. The first few maps take longer, because Node.js has to warm up.

### What it doesn't do

ParseCore-JS doesn't handle gameplay, skins or anything online, and it runs in Node.js, not in the browser. Some lazer mods
aren't there yet, for example Mirror, Strict Tracking, Wind Up and Hold Off.

### Contributing

Please read [CONTRIBUTING.md](https://github.com/O-Lib/parsecore-js/blob/master/CONTRIBUTING.md) first. You can see what's new in [CHANGELOG.md](https://github.com/O-Lib/parsecore-js/blob/master/CHANGELOG.md). To report a security issue, see [SECURITY.md](https://github.com/O-Lib/parsecore-js/blob/master/SECURITY.md).

### Licence

MIT, see [LICENSE](https://github.com/O-Lib/parsecore-js/blob/master/LICENSE). The formulas and constants come from osu!, see [THIRD_PARTY.md](https://github.com/O-Lib/parsecore-js/blob/master/THIRD_PARTY.md). ParseCore is
not affiliated with ppy.

The maps in `beatmaps/` belong to their mappers. We only use them for the tests, and they aren't part of the npm package.

### Contributors

<!-- contributors:start -->
<!-- contributors:end -->

<div align="center">

<img src="https://raw.githubusercontent.com/catppuccin/catppuccin/main/assets/footers/gray0_ctp_on_line.svg?sanitize=true" />

<code>&copy; 2026 <a href="https://github.com/O-Lib">O!Lib Team</a></code>

</div>
