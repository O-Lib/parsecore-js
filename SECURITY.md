<div align="center">

## Security Policy

**If you found a vulnerability, please tell us privately first. Thank you!**

</div>

### Supported versions

Security fixes go to the latest stable release. If you're on an older version,
please update before reporting, because the issue may already be fixed.

### Reporting a vulnerability

Please don't open a public GitHub issue for a security vulnerability.

Send a report to [security@olib.dev](mailto:security@olib.dev) with the subject
line:

```
[parsecore-js] Security Vulnerability Report
```

Please include:

* The affected versions (`npm ls parsecore-js`).
* Steps to reproduce. For a parser issue, attach the crafted `.osu` file.
* What it can cause (a crash, a hang, code execution, and so on).
* A suggested fix, if you have one.

### What counts as a security issue

ParseCore-JS reads untrusted `.osu` files, because bots and websites feed it maps
from their users. Security issues include:

* Anything in a file that can run code or change JavaScript's own objects
  (prototype pollution).
* Reading a small file takes very long or needs a lot of memory.
* Ways to cause a denial of service that still work if you follow the advice
  below.

### Maps from strangers

A map with millions of slider ticks only needs a few lines. ParseCore-JS doesn't
recognise such maps yet, so rating one can use up all the memory and end your
program. A `try` block doesn't help against that, and neither does a worker
thread.

If strangers can send you maps, limit the size of the files and rate each map in
a process of its own, with a limit for time and memory:

```js
// rate.mjs
import {BeatmapDecoder, OsuDifficultyCalculator, WorkingBeatmap} from "parsecore-js";

const beatmap = await BeatmapDecoder.fromPath(process.argv[2]);
const difficulty = new OsuDifficultyCalculator(new WorkingBeatmap(beatmap)).calculate();
console.log(difficulty.starRating);
```

```js
// bot.mjs
import {execFile} from "node:child_process";
import {promisify} from "node:util";

const run = promisify(execFile);

try {
    const {stdout} = await run(
        process.execPath,
        ["--max-old-space-size=512", "rate.mjs", "map.osu"],
        {timeout: 5000}
    );
    console.log(`${Number(stdout)} stars`);
} catch {
    console.log("This map can't be rated.");
}
```

### Response timeline

* We confirm that we got your report within 48 hours.
* We assess it within five business days.
* We release a fix within fourteen business days, depending on severity.

### Disclosure policy

We follow responsible disclosure. Once a fix is publicly available, we publish a
GitHub Security Advisory. If you want to be credited, we name you in the release
notes.

<div align="center">

<img src="https://raw.githubusercontent.com/catppuccin/catppuccin/main/assets/footers/gray0_ctp_on_line.svg?sanitize=true" />

<code>&copy; 2026 <a href="https://github.com/O-Lib">O!Lib Team</a></code>

</div>
