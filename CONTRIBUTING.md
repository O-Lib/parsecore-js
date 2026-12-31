<div align="center">

## Contributing to ParseCore-JS

**Thanks for taking the time!**

</div>

### Code of Conduct

This project follows a [Code of Conduct](CODE_OF_CONDUCT.md), and by taking part you agree to it. If someone breaks it,
write to [conduct@o-lib.dev](mailto:conduct@o-lib.dev).

### Keep the values exact

ParseCore-JS gives the same stars and pp as the game. Every change has to keep it that way.

**Don't tidy up the arithmetic.** Some of it looks clumsy, but a nicer formula gives a different number:

* `Math.fround(...)` is there because osu! works out a lot of its geometry in single precision and rounds after every
  step. If you remove one, every value after it drifts.
* `pow(x, 3)` from `src/core/math.ts` multiplies whole exponents out. `Math.pow` and `x ** 3` can round differently.
* `SQRT2` in the same file is `1.4142135623730950` on purpose. `Math.SQRT2` ends in `51`.
* Whole numbers are cut off with `| 0`, like in C#. `bankersRound(...)` rounds halves to the even number, which
  `Math.round` doesn't do.
* `introsort(...)` can swap notes that are at the same time, just like the game does. JavaScript's own `sort` keeps their
  order, and that changes the result.
* The random numbers in `src/core/prng.ts` have to be drawn in the same order as in the game. Draw one too many, and
  every note after it moves.

If a formula looks wrong to you, please check it against the game before you change it.

**Compare with the game, and say in the pull request how you did it.** Passing tests aren't enough. Their expected values
came from the game, so they can't show a mistake if they were changed together with the code.

### What we accept

* Bug fixes, also for values that no longer match the game.
* New formulas when the game changes how it rates something. Please show where they come from.
* New features that fit a library for beatmaps, stars and pp.
* Documentation, examples and typos.
* Tests, especially with strange maps.
* Faster code, as long as every value stays the same.
* Tooling and CI.

### What we don't accept

* Changes to values that already match the game.
* Breaking changes to the API that we haven't talked about. Please open an issue first.
* New runtime dependencies. ParseCore has none.
* Anything that helps with cheating or fake scores.

### Reporting a wrong value

These reports help us the most. Please tell us:

* The beatmap, as an ID or an attached `.osu` file.
* The game mode and the exact mods.
* What ParseCore-JS says and what the game says.
* Your version of ParseCore-JS and Node.js, and your operating system.

Please compare with the game itself. Other calculators are often behind after a rework.

### Reporting anything else

1. Try the latest version, because your problem may already be fixed.
2. Search the existing issues.
3. Cut your code down to the smallest piece that still shows the problem.

Tell us what you expected and what happened. If there is a stack trace, add all of it.

### Development setup

You need Node.js 22 or newer and npm.

```bash
git clone https://github.com/O-Lib/parsecore-js.git
cd parsecore-js

npm install
```

Check your work:

```bash
npm test
npm run lint
npm run typecheck
npm run clean_check
npm run build
```

To run only some of the tests, use `npm run test:parser`, `test:core`, `test:api`, `test:osu`, `test:taiko`,
`test:catch` or `test:mania`. `npm run test:watch` runs them again whenever you save a file.

The tests read the maps in `beatmaps/`, so you need neither the game nor the internet.

### Where things are

```
src/
  api/             what people use: Beatmap, Difficulty, Performance
  core/            everything the modes share
    accumulators/  strain that fades, and how its peaks are added up
    curve/         the curves of sliders, their ticks and repeats
    math.ts        everything that has to round like the game
    mods.ts        all mods, their settings and what they change
    mod-rules.ts   which mods exist in which mode, and which go together
    prng.ts        the random numbers of the game
  format/          reading and writing `.osu` files
  modes/           one folder per mode: its notes, its skills, pp and live pp
    osu/
    taiko/
    catch/
    mania/
  pipeline/        picks the right mode
  index.ts         what the package exports
  node.ts          reading and writing files, only for Node.js
tests/
  fixtures/        what the game says about the maps
beatmaps/          the maps for the tests
```

Put a new file next to the data it works with. If something is only true for one mode, it belongs in the folder of that
mode.

### Coding style

* We use TypeScript in `strict` mode. `npm run typecheck` must not show any errors.
* [Biome](https://biomejs.dev/) checks the code and the order of the imports. `npm run lint:fix` repairs what it can.
* Types and classes are written in `PascalCase`, functions and variables in `camelCase`. Use the words osu! uses, like
  `starRating`, so that people can find their way between the game and ParseCore.
* Everything public is exported from `src/index.ts`, or from `src/node.ts` if it needs Node.js.
* The main entry point has to run in a browser, so only `src/node.ts` may import from `node:`.
* Put our licence at the top of every file in `src/`.

Write a comment when the code can't explain itself, for example when a number has to be rounded in a special place:

```ts
// Float32 difficulty multipliers matching osu!lazer ModEasy / ModHardRock.
const EZ_RATIO = Math.fround(0.5);
```

### Pull requests

1. For anything bigger, open an issue first.
2. Start your branch from `master`.
3. Add or update the tests in `tests/`.
4. Run the commands from above.
5. Write in the description how you made sure that the values are still right.

### Commit messages

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <subject>
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`, `revert`.

Scopes: `beatmap`, `osu`, `taiko`, `catch`, `mania`, `mods`, `pp`, `scoring`,
`readme`, `docs`, `ci`, `packaging`.

Examples:

```
feat(mania): add the legacy pattern generators
fix(catch): work the hyper-dash grace period out at single precision
fix(beatmap): apply sample control points to hit objects when decoding
docs(readme): document the beatmap encoder
chore(ci): run the test suite on Node.js 22
```

### Reviews

You get a first review within five business days, and follow-up reviews within two or three. We look at the values first,
then at whether the code is correct, the tests and the style.

<div align="center">

<img src="https://raw.githubusercontent.com/catppuccin/catppuccin/main/assets/footers/gray0_ctp_on_line.svg?sanitize=true" />

<code>&copy; 2026 <a href="https://github.com/O-Lib">O!Lib Team</a></code>

</div>
