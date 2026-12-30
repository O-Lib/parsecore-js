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

## Features

- **All 4 rulesets + converts**: `osu!standard`, `osu!taiko`, `osu!catch`, and `osu!mania` (native and cross-mode
  conversions).
- **Exact parity with `osu!` C# (`2026.1204.0`)**: validated across 437 official reference cases covering SS and
  imperfect scores, Classic (`CL`) legacy score miss estimation, Difficulty Adjust (`DA`), custom clock rates (`DT`/`HT`
  `speedChange`), and key/dual-stage mods (`1K`–`10K`, `DS`).
- **Fast, data-oriented engine**: flat TypedArrays, zero-allocation hot loops, cached slider curves, and `"fast"` vs
  `"full"` beatmap parsing.
- **Rich analysis API**: star rating, performance points (`pp`), strain graphs (`strains`), step-by-step gradual
  calculation (`gradual` / `gradualPerformance`), `ifFC` simulation, and `.osu` `v128` encoding.
- **Runtime-agnostic & zero dependencies**: works in Browsers, Cloudflare Workers, Bun, Deno, and Node.js (with Node.js
  filesystem helpers isolated in `parsecore-js/node`).

## Installation

```bash
npm install parsecore-js
```

## Quick Start

### Browser, Workers, Bun, Deno, or Node.js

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

### Reading files in Node.js (`parsecore-js/node`)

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

## Mods

`mods` accepts an acronym string, a legacy bitmask number, or an array of acronyms / `ModSpec` objects:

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

## Mode Conversion, Strains, Gradual & `ifFC`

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

## Encoding (`.osu` v128)

Parse with `"full"` detail to preserve metadata, editor settings, colours, and hit samples when re-encoding:

```ts
import {Beatmap} from "parsecore-js";
import {readBeatmapFile, writeBeatmapFile} from "parsecore-js/node";

const full = await readBeatmapFile("./map.osu", "full");
const osuText = full.encode();

await writeBeatmapFile("./map-v128.osu", full);
```

## Development

```bash
npm test            # Run all test suites (Vitest)
npm run typecheck   # Strict TypeScript check
npm run lint        # Biome lint & import sorting
npm run clean_check # Unused files/exports check (Knip)
npm run build       # Build ESM + CJS + type declarations (tsdown)
```

### Documentation

Guides and the API reference live at
[parsecore.js-docs.com](https://parsercore.js-docs.com).

## License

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
