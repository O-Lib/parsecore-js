<div align="center">

## Contributing to ParseCore-JS

**Thank you for taking the time to contribute.**

</div>

### Code of Conduct

This project follows a [Code of Conduct](CODE_OF_CONDUCT.md). By participating,
you agree to uphold it. Report unacceptable behaviour to
[conduct@o-lib.dev](mailto:conduct@o-lib.dev).

### The one rule that matters

ParseCore-JS's star ratings and pp values are identical, to the last bit, to
the ones the game awards. That guarantee is the whole product, and every change
has to preserve it.

Two things follow from it.

**Do not tidy the arithmetic.** A great deal of what looks clumsy in TypeScript
is load-bearing, and rewriting it changes the answer:

* `toF32(...)` (`Math.fround`) calls are not decoration. Much of osu!'s
  geometry runs in single precision and narrows at every step, so each call
  marks exactly where a value stops being a double. Removing one drifts every
  result downstream of it.
* `pow(x, 3)` in `src/Utils/DiffUtils.ts` with a whole-number exponent
  multiplies out rather than calling `Math.pow` or `x ** 3`. Even `SQRT2` in
  `DiffUtils.ts` (`1.4142135623730950`) intentionally differs from
  `Math.SQRT2` (`1.4142135623730951`).
* Integer conversions truncate toward zero with `toInt(...)`, ties round to the
  nearest even integer with `roundHalfEven(...)` (not `Math.round`), and chords
  are ordered by `LegacySortHelper.sort(...)` — an unstable depth-limited
  quicksort/heapsort — instead of JavaScript's stable `Array.prototype.sort`.
* The order values are drawn from `LegacyRandom` is fixed. Draw one too many or
  one too few and every note after it moves.

If a formula reads badly to you, assume it is deliberate until you have checked.

**Prove a change against the game, not against the previous answer.** Anything
that touches a calculation has to be verified against the values the game
itself awards, and the pull request should say how. "The tests still pass" is
not the same claim: the test suite pins values that were themselves taken from
the game, so a wrong change to both would look green.

### What we accept

* **Bug fixes**, including a value that has drifted.
* **Algorithm updates** when the game changes how something is rated, with
  evidence.
* **New functionality** within the library's scope.
* **Documentation**, examples, typos.
* **Tests**, especially awkward beatmaps and edge cases.
* **Performance work**, as long as every value stays identical.
* **Tooling and CI.**

### What we do not accept

* Anything that changes a computed value the library already gets right.
* Breaking API changes without prior discussion. Open an issue first.
* New runtime dependencies. The library deliberately has none.
* Anything intended to help with cheating or score manipulation.

### Reporting a wrong value

This is the report we care most about, so please make it precise:

* The beatmap, by ID or attached `.osu` file.
* The game mode and the exact mods.
* What ParseCore-JS returned and what the game awards.
* The ParseCore-JS version, the Node.js version, and the operating system.

Compare against the game itself rather than against a third-party calculator,
which often lags behind a rework.

### Reporting anything else

1. Check the latest version; your problem may already be fixed.
2. Search the existing issues.
3. Reduce it to the smallest snippet that still shows the problem.

Include what you expected, what happened, and the full stack trace if there is
one.

### Development setup

You need Node.js 18 or newer and npm.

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

You can also run targeted suites during development (`npm run test:parser`,
`npm run test:rulesetOsu`, `npm run test:rulesetTaiko`,
`npm run test:rulesetCatch`, `npm run test:rulesetMania`,
`npm run test:utils`, or `npm run test:watch`).

The test suite reads the beatmaps under `beatmaps/`, so it needs no network and
no game installation.

### How the code is laid out

The library is organised by what a value depends on rather than by what a
caller wants:

```
src/
  Enums/         file format, hit object, sample, spline, mod and pattern enums
  Interfaces/    contracts for mods, hit objects, converters and processors
  Parse/         decoding, encoding, beatmap sections, control points and breaks
  Ruleset/       shared base for rulesets, difficulty, mods, objects, scoring
                 and WorkingBeatmap
  RulesetOsu/    osu!standard objects, conversion, mods, skills and pp
  RulesetTaiko/  osu!taiko objects, conversion, mods, skills and pp
  RulesetCatch/  osu!catch objects, conversion, mods, skills and pp
  RulesetMania/  osu!mania objects, conversion, pattern generators, mods, skills and pp
  Utils/         single precision (toF32), 32-bit ints (toInt), LegacyRandom,
                 LegacySortHelper, math, path approximation and vectors
  index.ts       public exports and ruleset registration
```

A new file belongs with the layer whose data it works on. Anything that reads a
beatmap before it belongs to a mode goes under `src/Parse/` or
`src/Ruleset/Objects/`; anything that is true only for one mode goes under that
mode's `src/Ruleset<Mode>/` directory.

### Coding standards

* TypeScript in `strict` mode (`tsconfig.json`), passing `npm run typecheck`
  with no errors.
* Linting and import ordering are enforced by [Biome](https://biomejs.dev/)
  (`biome.json`). Run `npm run lint` before opening a pull request, or
  `npm run lint:fix` to apply safe fixes.
* Classes, interfaces, types, and enums use `PascalCase`, methods, properties,
  and local variables use `camelCase`, keeping osu!'s domain vocabulary (`starRating`, `applyToBeatmap`,
  `WorkingBeatmap`) so a reader can move
  between the game's source and the library without translating.
* Keep public API exports centralised in `src/index.ts`, and do not remove the
  `RulesetInfo.register(...)` call at the top of `src/index.ts`.

Comments earn their place by explaining a decision the code cannot. Most of
them here mark a precision, constant, or ordering quirk:

```ts
// biome-ignore lint/suspicious/noApproximativeNumericConstant: <Math.SQRT2 !== DiffUtils.SQRT2>
export const SQRT2 = 1.4142135623730950;
```

A comment restating the line below it does not.

### Pull requests

1. Open an issue first for anything non-trivial.
2. Branch from `main`.
3. Add or update Vitest tests under `tests/`.
4. Make sure `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build`
   are clean.
5. Say in the description how you checked that no value moved.

### Commit guidelines

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <subject>
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`.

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

### Review process

* A first review lands within five business days.
* Follow-up reviews land within two or three.

Reviewers check the values first, then correctness, tests, and style.

<div align="center">

<img src="https://raw.githubusercontent.com/catppuccin/catppuccin/main/assets/footers/gray0_ctp_on_line.svg?sanitize=true" />

<code>&copy; 2026 <a href="https://github.com/O-Lib">O!Lib Team</a></code>

</div>
