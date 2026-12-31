<div align="center">

![ParseCore-JS](https://i.imgur.com/gpJ6lzr.png)

**A JavaScript library for osu! beatmaps: parsing, mods, star rating and performance points.**

[![NPM Version](https://img.shields.io/npm/v/parsecore-js?style=for-the-badge&color=pink)](https://www.npmjs.com/package/parsecore-js)
[![NPM Downloads](https://img.shields.io/npm/dt/parsecore-js?style=for-the-badge&color=purple)](https://www.npmjs.com/package/parsecore-js)
[![Node.js](https://img.shields.io/node/v/parsecore-js?style=for-the-badge&color=blue)](https://www.npmjs.com/package/parsecore-js)
[![License](https://img.shields.io/github/license/O-Lib/parsecore-js?style=for-the-badge&color=green)](LICENSE)
[![Docs](https://img.shields.io/badge/docs-docusaurus-61dafb?style=for-the-badge&logo=docusaurus)](https://parsercore.js-docs.com)
[![CI](https://img.shields.io/github/actions/workflow/status/O-Lib/parsecore-js/ci.yml?branch=master&style=for-the-badge&logo=githubactions&logoColor=white&label=tests)](https://github.com/O-Lib/parsecore-js/actions/workflows/ci.yml)
[![Discord](https://img.shields.io/discord/1499516844711608350?style=for-the-badge&logo=discord&label=discord&color=5865F2)](https://discord.gg/9p7whE7QxQ)

</div>

### Overview

ParseCore-JS reads and writes `.osu` beatmaps and calculates star ratings and performance points for all four game
modes: osu!, taiko, catch and mania, including converts and mods.

It runs in browsers, Cloudflare Workers, Bun, Deno and Node.js. You give it the text of a map, and a few lines later you
have the stars and the pp. The values are the ones the game awards, and we [checked them](#accuracy) against it.

ParseCore also exists [for Rust](https://github.com/O-Lib/parsecore-rust) and
[for Python](https://github.com/O-Lib/parsecore).

### Features

* Get stars and pp in all four modes. osu! maps work in the other modes too.
* Use mods with their settings: `DT` at 1.2x, your own AR and CS with `DA`, or `4K` with two stages in mania.
* Show pp while someone is playing, or draw a graph of how hard a map is.
* Find out what a score would be worth without its misses.
* Rate scores from before lazer. ParseCore uses their points to work out how often the combo broke.
* Save a map in the newest `.osu` format, v128.
* Most maps take one to three milliseconds. ParseCore is about 11,500 lines of TypeScript with no dependencies.

### Installation

ParseCore needs Node.js 22 or newer if you run it in Node.

```bash
npm install parsecore-js
```

It comes with types, and works with both `import` and `require`.

### Quick start

```ts
import {Beatmap, Difficulty, Performance} from "parsecore-js";

// Use "fast" when you only need difficulty/PP (skips metadata, editor, colours, and audio samples).
// Use "full" when you need metadata, editor settings, colours, or re-encoding.
const beatmap = new Beatmap(osuFileText, "fast");

const difficulty = new Difficulty({mods: "HDDT"}).calculate(beatmap);
const performance = new Performance(difficulty);

const ss = performance.calculate();
const score = performance.calculate({
    maxCombo: 1200,
    n100: 5,
    n50: 1,
    misses: 2
});

console.log(difficulty.starRating, ss.pp, score.pp);
```

You only need to work out the difficulty once, then you can rate as many scores with it as you like. Leave out the score
to get the pp for a perfect play.

In osu! you can also pass the accuracy yourself. It goes from 0 to 1, so 98.5% is `0.985`.

#### Reading files in Node.js

Everything that touches your disk is in `parsecore-js/node`, so the rest also works in a browser:

```ts
import {Difficulty, Performance} from "parsecore-js";
import {readBeatmapFile, readBeatmapFileSync} from "parsecore-js/node";

const beatmap = await readBeatmapFile("./map.osu", "fast");
// or synchronous:
// const beatmap = readBeatmapFileSync("./map.osu", "fast");

const difficulty = new Difficulty({mods: "HDDT"}).calculate(beatmap);
const performance = new Performance(difficulty).calculate();
console.log(performance.pp);
```

#### Mods

`mods` takes letters, the number from an old score, or a list if you want to change settings:

```ts
// Acronym string
new Difficulty({mods: "HDDTHR"});

// Legacy bitmask (HD | HR | DT)
new Difficulty({mods: 8 | 16 | 64});

// Custom rate & Difficulty Adjust
new Difficulty({
    mods: [
        {acronym: "DT", speedChange: 1.2},
        {acronym: "DA", cs: 5.2, ar: 9.5, od: 8.5, hp: 6}
    ]
});

// Classic mod (osu!stable slider accuracy & legacy total score estimation)
const diff = new Difficulty({mods: "HDCL"}).calculate(beatmap);
const perf = new Performance(diff).calculate({
    maxCombo: 980,
    n100: 8,
    misses: 1,
    legacyTotalScore: 18500000
});

// osu!catch DA with Hard Rock offsets
new Difficulty({
    mode: "catch",
    mods: [{acronym: "DA", cs: 5.2, ar: 9.3, hp: 6, hardRockOffsets: true}]
});

// osu!mania key & dual-stage conversion mods
new Difficulty({mode: "mania", mods: "4KDS"});
```

Speeds outside the range the game allows are moved to its edge: 1.01 to 2 for `DT` and `NC`, 0.5 to 0.99 for `HT` and
`DC`. If two mods don't go together, like `DT` and `HT`, you get an error.

#### Other modes, graphs and live pp

```ts
// Explicit convert (e.g. osu!standard beatmap played in Taiko)
const taikoDiff = new Difficulty({mode: "taiko", mods: "DT"}).calculate(beatmap);

// Strain peaks over time (for difficulty graphs & diffspike analysis)
const strains = new Difficulty({mods: "HDDT"}).strains(beatmap);

// Gradual difficulty & performance (object-by-object)
const gradual = new Difficulty({mods: "DT"}).gradual(beatmap);
for (const step of gradual) {
    // step.starRating, step.maxCombo
}

const gradualPerf = new Difficulty({mods: "DT"}).gradualPerformance(beatmap);
const at100th = gradualPerf.nth(99, {n100: 2, misses: 0});

// "If FC" PP simulation (removes misses & restores maxCombo)
const ifFc = new Performance(diff).calculate({maxCombo: 450, n100: 6, misses: 3, ifFC: true});
```

`gradual` goes through the map one object at a time, and `nth` skips ahead if you don't need every step. `strains` is
what you want for a graph. The skills use different scales, so you can't compare an aim bar with a speed bar.

#### Saving maps

Read the map with `"full"` first. `"fast"` skips the title, the colours and everything else that pp doesn't need, so
they
would be missing in the new file.

```ts
import {readBeatmapFile, writeBeatmapFile} from "parsecore-js/node";

const full = await readBeatmapFile("./map.osu", "full");
const osuText = full.encode();

await writeBeatmapFile("./map-v128.osu", full);
```

Storyboards are not kept. Maps from before file version 8 can get slightly different stars, because the new format
counts
their slider ticks in another way. In our tests that was 0.001 stars at most.

#### Maps from strangers

A few lines are enough to build a slider with 180 million ticks. ParseCore throws a `RangeError` when a map turns into
more than 2 million objects, so put a `try` around the calculation if you run a bot or a website. Limit the size of the
files too.

### Accuracy

We compared ParseCore-JS with the game itself, osu! 2026.1204.0. These are stars, their parts, pp and its parts, for
real
maps with all kinds of mods and scores:

|       | Cases | Values | Different |
|-------|-------|--------|-----------|
| osu!  | 117   | 3,177  | 0         |
| taiko | 117   | 1,638  | 0         |
| catch | 99    | 594    | 0         |
| mania | 104   | 728    | 0         |

Of these 6,137 values, 5,661 are the same down to the last bit. The others differ somewhere after the 14th digit. The
biggest difference in pp was 0.0000000000004.

All of this is in `npm test`, so you can check it yourself.

We also broke 169,853 maps on purpose. None of them made ParseCore crash or hang, and all of them got normal numbers for
stars and pp.

### Speed

These are averages over the 36 maps in `beatmaps/`, compared with our first JavaScript version. We measured them with
Node.js 24, and the four modes include reading the map:

|       | Before   | Now     |      |
|-------|----------|---------|------|
| read  | 3.25 ms  | 0.77 ms | 4.2x |
| osu!  | 24.56 ms | 9.15 ms | 2.7x |
| taiko | 2.40 ms  | 0.79 ms | 3.1x |
| catch | 2.87 ms  | 0.74 ms | 3.9x |
| mania | 5.19 ms  | 1.58 ms | 3.3x |

osu! looks slow here because one of its 14 maps is an hour long.

### Coming from the first version

| Before                                         | Now                                                      |
|------------------------------------------------|----------------------------------------------------------|
| `BeatmapDecoder.fromText(text)`                | `new Beatmap(text, "full")`                              |
| `BeatmapDecoder.fromPath(path)`                | `readBeatmapFile(path, "full")` from `parsecore-js/node` |
| `new OsuModHidden()`, `new OsuModDoubleTime()` | `"HDDT"`                                                 |
| `WorkingBeatmap`, `OsuDifficultyCalculator`    | `new Difficulty({mods}).calculate(beatmap)`              |
| `ScoreInfo`, `HitResult`                       | an object like `{n100: 5, misses: 2}`                    |
| `OsuPerformanceCalculator`                     | `new Performance(difficulty).calculate(score)`           |
| `BeatmapEncoder`                               | `beatmap.encode()`                                       |

### What it doesn't do

ParseCore doesn't handle gameplay, skins or anything online. You can pass `WU`, `WD`, `AS`, `RD` and `TP`, but they
don't
change the values, although the game speeds these maps up, slows them down or shuffles them.

### Contributing

Please read [CONTRIBUTING.md](CONTRIBUTING.md) first. To report a security issue, see [SECURITY.md](SECURITY.md). These
are the commands you need:

```bash
npm test            # Run all test suites (Vitest)
npm run typecheck   # Strict TypeScript check
npm run lint        # Biome lint & import sorting
npm run clean_check # Unused files/exports check (Knip)
npm run build       # Build ESM + CJS + type declarations (tsdown)
```

Guides and the API reference live at
[parsecore.js-docs.com](https://parsecore.js-docs.com).

### Licence

MIT, see [LICENSE](LICENSE). The formulas and constants come from osu!, see [THIRD_PARTY.md](THIRD_PARTY.md). ParseCore
is
not affiliated with ppy.

The maps in `beatmaps/` belong to their mappers. They are only here so that the tests have something real to check.

### Contributors

Thank you to everyone who has helped with ParseCore-JS!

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
