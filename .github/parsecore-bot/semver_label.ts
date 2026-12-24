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

import {GitHubClient} from "./github.ts";

const MAJOR_LABEL = "Semver: Major";
const TYPE_TO_LABEL: Record<string, string> = {
    feat: "Semver: Minor",
    fix: "Semver: Patch",
    perf: "Semver: Patch"
};
const ALL_SEMVER_LABELS = new Set([MAJOR_LABEL, ...Object.values(TYPE_TO_LABEL)]);

const TITLE_RE = /^(?<type>[a-z]+)(?:\([^)]*\))?(?<bang>!)?:\s/;

export function semverLabelFor(title: string, body = ""): string | null {
    const match = title.trim().match(TITLE_RE);
    if (!match?.groups) return null;
    if (match.groups.bang || `${title}\n${body}`.includes("BREAKING CHANGE")) {
        return MAJOR_LABEL;
    }
    return TYPE_TO_LABEL[match.groups.type] ?? null;
}

export function reconcile(current: Set<string>, target: string | null): [string[], string[]] {
    const keep = target ? new Set([target]) : new Set<string>();
    const toRemove = [...current].filter(l => ALL_SEMVER_LABELS.has(l) && !keep.has(l)).sort();
    const toAdd = target && !current.has(target) ? [target] : [];
    return [toAdd, toRemove];
}

interface PullResponse {
    title: string;
    body: string | null;
    labels: Array<{name: string}>;
}

async function runCi(): Promise<number> {
    const prNumber = process.env.PR_NUMBER;
    if (!prNumber) {
        console.error("PR_NUMBER is required");
        return 2;
    }
    const gh = GitHubClient.fromEnv();
    const pull = await gh.request<PullResponse>("GET", gh.repoPath(`/pulls/${prNumber}`));
    const target = semverLabelFor(pull.title, pull.body ?? "");
    const current = new Set(pull.labels.map(l => l.name));
    const [toAdd, toRemove] = reconcile(current, target);

    for (const name of toRemove) {
        await gh.request("DELETE", gh.repoPath(`/issues/${prNumber}/labels/${encodeURIComponent(name)}`));
        console.log(`removed ${JSON.stringify(name)}`);
    }
    if (toAdd.length > 0) {
        await gh.request("POST", gh.repoPath(`/issues/${prNumber}/labels`), {labels: toAdd});
        for (const name of toAdd) {
            console.log(`added ${JSON.stringify(name)}`);
        }
    }
    if (toAdd.length === 0 && toRemove.length === 0) {
        console.log(`no change (target: ${JSON.stringify(target)})`);
    }
    return 0;
}

function selfTest(): number {
    let ok = true;
    const cases: Array<[string, string | null]> = [
        ["fix(pp): correct taiko scroll speed", "Semver: Patch"],
        ["feat(mods): add lazer classic", "Semver: Minor"],
        ["feat!: drop Node 18", "Semver: Major"],
        ["refactor(pp)!: rename Difficulty", "Semver: Major"],
        ["perf: speed up strain calc", "Semver: Patch"],
        ["docs: fix a typo", null],
        ["chore: bump deps", null],
        ["not a conventional title", null]
    ];

    for (const [title, expected] of cases) {
        const got = semverLabelFor(title);
        const pass = got === expected;
        if (!pass) ok = false;
        console.log(`  [${pass ? "ok" : "FAIL"}] ${JSON.stringify(title)} -> ${JSON.stringify(got)} (expected ${JSON.stringify(expected)})`);
    }

    const breaking = semverLabelFor("fix: x", "body\n\nBREAKING CHANGE: y");
    if (breaking !== MAJOR_LABEL) {
        ok = false;
        console.log(`  [FAIL] BREAKING CHANGE footer -> ${JSON.stringify(breaking)}`);
    }

    const reconCases: Array<[string[], string | null, [string[], string[]]]> = [
        [["Status: Confirmed"], "Semver: Minor", [["Semver: Minor"], []]],
        [["Semver: Patch"], "Semver: Minor", [["Semver: Minor"], ["Semver: Patch"]]],
        [["Semver: Minor"], "Semver: Minor", [[], []]],
        [["Semver: Patch", "bug"], null, [[], ["Semver: Patch"]]]
    ];
    for (const [current, target, expected] of reconCases) {
        const got = reconcile(new Set(current), target);
        const pass = JSON.stringify(got) === JSON.stringify(expected);
        if (!pass) ok = false;
        console.log(`  [${pass ? "ok" : "FAIL"}] reconcile(${JSON.stringify(current)}, ${JSON.stringify(target)}) -> ${JSON.stringify(got)}`);
    }

    return ok ? 0 : 1;
}

const code = process.argv.includes("--self-test") ? selfTest() : await runCi();
process.exit(code);
