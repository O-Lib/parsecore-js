<div align="center">

## Security Policy

**If you found a vulnerability, please tell us privately first. Thank you!**

</div>

### Supported versions

Security fixes go to the latest stable release. If you're on an older version,
please update before reporting, because the issue may already be fixed.

### Reporting a vulnerability

Please don't open a public GitHub issue for a security vulnerability.

Send a report to [security@o-lib.dev](mailto:security@o-lib.dev) with the subject
line:

```
[parsecore-js] Security Vulnerability Report
```

Please include:

* The affected versions (`npm ls parsecore-js`).
* Steps to reproduce. For a parser issue, attach the crafted `.osu` file.
* What it can cause (a crash, resource exhaustion, code execution, and so on).
* A suggested fix, if you have one.

### What counts as a security issue

ParseCore-JS reads untrusted `.osu` files, because bots and websites feed it maps
from their users. Security issues include:

* Crafted beatmap files that cause crashes, hangs, or unbounded memory or CPU
  usage (pathological slider curves, excessive repeat counts, malformed
  sections).
* Anything that lets a file run code or pollute prototypes.
* Ways to cause a denial of service while decoding, encoding or calculating.

ParseCore throws a `RangeError` for maps that turn into more than 2 million
objects. That is on purpose, so please catch it if strangers can send you maps.
Limit the size of the files too, because reading a huge file takes a while even
if nothing is wrong with it.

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
