# Contributing to ParseCore-JS

Thanks for taking the time! This project follows a [Code of Conduct](CODE_OF_CONDUCT.md).

### Keep the values right

ParseCore-JS gives the same values as the game. Only the last digits can differ, because JavaScript rounds `Math.exp` and
similar functions in its own way. Every change has to keep it that way.

* Don't tidy up the arithmetic. A nicer formula often gives a different number, even if it's the same on paper.
* Keep every `toF32`. The game calculates many things with 32-bit numbers and rounds after each step, so we do too.
* Use our helpers instead of the ones from JavaScript where the code already does:

  | Use | Instead of | Because |
  |---|---|---|
  | `pow` from `DiffUtils.ts` | `Math.pow` and `**` | it multiplies whole exponents out |
  | `SQRT2` from `DiffUtils.ts` | `Math.SQRT2` | the last digit is different |
  | `toInt` | `Math.floor` and `Math.round` | it cuts towards zero |
  | `roundHalfEven` | `Math.round` | 2.5 becomes 2 |
  | `LegacySortHelper.sort` | `Array.prototype.sort` | notes at the same time have to end up in the game's order |

* Don't change how often or in which order `LegacyRandom` is asked for a number. Otherwise every note after that moves.
* Check your results against the game, not against what ParseCore-JS said before. If an expected value in a test has to
  change, say in the pull request how you checked it.

### Setting it up

You need Node.js 22 or newer.

```bash
git clone https://github.com/O-Lib/parsecore-js.git
cd parsecore-js
npm ci
```

### Where things are

```
src/
  Parse/         reading and writing maps, their sections and timing
  Ruleset/       what all modes share: objects, mods, scores and WorkingBeatmap
  RulesetOsu/    one folder per mode: its objects, mods, skills and pp
  RulesetTaiko/
  RulesetCatch/
  RulesetMania/  also turns osu! maps into columns
  Utils/         rounding, random numbers, sorting, curves
  Enums/         names for the numbers in a file
  Interfaces/    what mods, objects and converters can do
  index.ts       everything that users can import
tests/           one file per mode, and one each for parsing, shared code and Utils
beatmaps/        the maps for the tests
```

If users should be able to import something new, export it in `src/index.ts`. Please leave the `RulesetInfo.register` line
there alone, because nothing works without it.

### Checking your work

```bash
npm test
npm run lint
npm run typecheck
npm run clean_check
npm run build
```

`npm run lint:fix` repairs most of what the linter finds, and `clean_check` looks for code that nobody uses. While you're
working on one mode, `npm run test:rulesetOsu` only runs its tests. The others are called `test:rulesetTaiko`,
`test:rulesetCatch`, `test:rulesetMania`, `test:ruleset`, `test:parser` and `test:utils`.

If your test needs a map, please write a short one as text, like many of the tests already do. Real maps belong to their
mappers.

### Style

* Put our licence at the top of every `.ts` file, with the same text as in the other files.
* Give every exported class and function a short `/** */` comment that says what it is for.
* Use the game's names, like `starRating` and `WorkingBeatmap`, so that people who know osu!'s code find their way around.

### Reporting a wrong value

Tell us the map, the mode, the mods, what ParseCore-JS says and what the game says. We also need your version of
ParseCore-JS and Node.js. Other calculators are often behind the game, so please compare with the game itself.

### Pull requests

If you're planning something bigger, open an issue first so we can talk about it. Then branch off `master`.

Titles follow [Conventional Commits](https://www.conventionalcommits.org/), like `fix(catch): ...`. The scopes are
`beatmap`, `osu`, `taiko`, `catch`, `mania`, `mods`, `pp`, `scoring`, `readme`, `docs`, `ci` and `packaging`. We don't
accept new runtime dependencies or anything that helps with cheating.

<div align="center">

<img src="https://raw.githubusercontent.com/catppuccin/catppuccin/main/assets/footers/gray0_ctp_on_line.svg?sanitize=true" />

<code>&copy; 2026 <a href="https://github.com/O-Lib">O!Lib Team</a></code>

</div>
