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

import {GitHubClient, GitHubError} from "./github.ts";

const CHANGELOG_PATH = "CHANGELOG.md";
const PACKAGE_JSON_PATH = "package.json";

type Bump = "major" | "minor" | "patch";

const BUMP_RANK: Record<Bump, number> = {major: 3, minor: 2, patch: 1};
const LABEL_BUMP: Record<string, Bump> = {
    "Semver: Major": "major",
    "Semver: Minor": "minor",
    "Semver: Patch": "patch"
};

const TYPE_HEADING: Record<string, string> = {
    feat: "Features",
    fix: "Bug fixes",
    perf: "Performance"
};

const TITLE_RE = /^(?<type>[a-z]+)(?:\((?<scope>[^)]*)\))?!?:\s*(?<subject>.+)$/;

export function bumpFromLabels(labels: string[]): Bump | null {
    const bumps = labels.map(name => LABEL_BUMP[name]).filter((b): b is Bump => b !== undefined);
    if (bumps.length === 0) return null;
    return bumps.reduce((best, b) => (BUMP_RANK[b] > BUMP_RANK[best] ? b : best));
}

export function nextVersion(current: string, bump: Bump | null): string | null {
    if (bump === null) return null;
    const [major, minor, patch] = current.split(".").map(Number);
    if (bump === "major") return `${major + 1}.0.0`;
    if (bump === "minor") return `${major}.${minor + 1}.0`;
    return `${major}.${minor}.${patch + 1}`;
}

export function changelogSection(version: string, date: string, titles: string[]): string {
    const groups: Record<string, string[]> = {};
    for (const title of titles) {
        const match = title.trim().match(TITLE_RE);
        if (!match?.groups) continue;
        const heading = TYPE_HEADING[match.groups.type];
        if (!heading) continue;
        const scope = match.groups.scope;
        const subject = match.groups.subject.trim().replace(/@/g, "");
        const prefix = scope ? `**${scope}:** ` : "";
        groups[heading] ??= [];
        groups[heading].push(`- ${prefix}${subject}`);
    }

    const lines = [`## ${version} - ${date}`, ""];
    for (const heading of ["Features", "Bug fixes", "Performance"]) {
        if (groups[heading]) {
            lines.push(`### ${heading}`, ...groups[heading], "");
        }
    }
    return `${lines.join("\n").trimEnd()}\n`;
}

export function readCurrentVersion(packageJsonText: string): string {
    const pkg = JSON.parse(packageJsonText) as {version?: string};
    if (!pkg.version || !/^\d+\.\d+\.\d+$/.test(pkg.version)) {
        throw new Error('no "version": "x.y.z" found in package.json');
    }
    return pkg.version;
}

function labelFor(bump: Bump): string {
    return {major: "Semver: Major", minor: "Semver: Minor", patch: "Semver: Patch"}[bump];
}

interface RepoResponse {
    default_branch: string;
    owner: {login: string};
}

interface TagResponse {
    name: string;
    commit: {sha: string};
}

interface CommitResponse {
    commit: {author: {date: string}};
}

interface PullResponse {
    number: number;
    title: string;
    merged_at: string | null;
    html_url: string;
    labels: Array<{name: string}>;
}

interface ContentResponse {
    content: string;
    sha: string;
}

async function putFile(gh: GitHubClient, path: string, content: string, branch: string, message: string): Promise<void> {
    let sha: string | undefined;
    try {
        const existing = await gh.request<ContentResponse>(
            "GET",
            gh.repoPath(`/contents/${path}?ref=${encodeURIComponent(branch)}`)
        );
        sha = existing.sha;
    } catch (err) {
        if (!(err instanceof GitHubError && err.status === 404)) throw err;
    }
    await gh.request("PUT", gh.repoPath(`/contents/${path}`), {
        message,
        content: Buffer.from(content, "utf-8").toString("base64"),
        branch,
        ...(sha ? {sha} : {})
    });
}

async function runCi(): Promise<number> {
    const gh = GitHubClient.fromEnv();
    const repoInfo = await gh.request<RepoResponse>("GET", gh.repoPath(""));
    const defaultBranch = repoInfo.default_branch;

    const tags = await gh.request<TagResponse[]>("GET", gh.repoPath("/tags?per_page=1"));
    let since: Date | null = null;
    if (tags.length > 0) {
        const commit = await gh.request<CommitResponse>("GET", gh.repoPath(`/commits/${tags[0].commit.sha}`));
        since = new Date(commit.commit.author.date);
    }

    const pulls = await gh.paginate<PullResponse>(
        gh.repoPath(`/pulls?state=closed&base=${encodeURIComponent(defaultBranch)}&sort=updated&direction=desc&per_page=100`)
    );
    const merged: PullResponse[] = [];
    for (const pull of pulls) {
        if (!pull.merged_at) continue;
        if (since && new Date(pull.merged_at) <= since) break;
        merged.push(pull);
    }

    const labels = merged.flatMap(pull => pull.labels.map(l => l.name));
    const bump = bumpFromLabels(labels);
    if (!bump) {
        console.log("nothing releasable merged since the last tag");
        return 0;
    }

    const pkgFile = await gh.request<ContentResponse>(
        "GET",
        gh.repoPath(`/contents/${PACKAGE_JSON_PATH}?ref=${encodeURIComponent(defaultBranch)}`)
    );
    const pkgText = Buffer.from(pkgFile.content, "base64").toString("utf-8");
    const current = readCurrentVersion(pkgText);
    const version = nextVersion(current, bump);
    if (!version) return 0;
    console.log(`${merged.length} merged PR(s), bump=${bump}: ${current} -> ${version}`);

    const branch = `release/v${version}`;
    const baseBranch = await gh.request<{commit: {sha: string}}>(
        "GET",
        gh.repoPath(`/branches/${encodeURIComponent(defaultBranch)}`)
    );
    const headSha = baseBranch.commit.sha;
    try {
        await gh.request("POST", gh.repoPath("/git/refs"), {ref: `refs/heads/${branch}`, sha: headSha});
    } catch (err) {
        if (err instanceof GitHubError && err.status === 422) {
            await gh.request("PATCH", gh.repoPath(`/git/refs/heads/${branch}`), {sha: headSha, force: true});
        } else {
            throw err;
        }
    }

    const newPkg = pkgText.replace(/("version"\s*:\s*)"\d+\.\d+\.\d+"/, `$1"${version}"`);
    await putFile(gh, PACKAGE_JSON_PATH, newPkg, branch, `chore: bump version to ${version}`);

    const today = new Date().toISOString().slice(0, 10);
    const section = changelogSection(
        version,
        today,
        merged.map(p => p.title)
    );
    let body = "# Changelog\n\n";
    try {
        const existing = await gh.request<ContentResponse>(
            "GET",
            gh.repoPath(`/contents/${CHANGELOG_PATH}?ref=${encodeURIComponent(branch)}`)
        );
        body = Buffer.from(existing.content, "base64").toString("utf-8");
    } catch (err) {
        if (!(err instanceof GitHubError && err.status === 404)) throw err;
    }

    let mergedBody: string;
    if (body.trimStart().startsWith("# ")) {
        const newlineIdx = body.indexOf("\n");
        const head = newlineIdx === -1 ? body : body.slice(0, newlineIdx);
        const rest = newlineIdx === -1 ? "" : body.slice(newlineIdx + 1).trimStart();
        mergedBody = `${head}\n\n${section}\n${rest}`;
    } else {
        mergedBody = `# Changelog\n\n${section}\n${body}`;
    }
    await putFile(gh, CHANGELOG_PATH, mergedBody, branch, `docs: changelog for ${version}`);

    const title = `release: v${version}`;
    const prBody =
        `This gets version ${version} ready: it updates the version number and the changelog.\n\n` +
        `After merging, publish a GitHub release with the tag \`v${version}\` to put it on npm.\n\n${section}`;
    const existingPr = await gh.request<PullResponse[]>(
        "GET",
        gh.repoPath(`/pulls?state=open&head=${encodeURIComponent(`${repoInfo.owner.login}:${branch}`)}`)
    );
    if (existingPr.length > 0) {
        await gh.request("PATCH", gh.repoPath(`/pulls/${existingPr[0].number}`), {title, body: prBody});
        console.log(`updated ${existingPr[0].html_url}`);
    } else {
        const pr = await gh.request<PullResponse>("POST", gh.repoPath("/pulls"), {
            title,
            body: prBody,
            base: defaultBranch,
            head: branch
        });
        await gh.request("POST", gh.repoPath(`/issues/${pr.number}/labels`), {labels: [labelFor(bump)]});
        console.log(`opened ${pr.html_url}`);
    }
    return 0;
}

function selfTest(): number {
    let ok = true;
    const check = (label: string, got: unknown, expected: unknown) => {
        const pass = got === expected;
        if (!pass) ok = false;
        console.log(`  [${pass ? "ok" : "FAIL"}] ${label}: ${JSON.stringify(got)}`);
    };

    const cases: Array<[string[], Bump | null]> = [
        [["Semver: Patch", "Semver: Minor"], "minor"],
        [["Semver: Major", "Semver: Patch"], "major"],
        [["Status: Confirmed"], null],
        [[], null]
    ];
    for (const [labels, expected] of cases) {
        check(`bumpFromLabels(${JSON.stringify(labels)})`, bumpFromLabels(labels), expected);
    }

    check("nextVersion 1.2.3 minor", nextVersion("1.2.3", "minor"), "1.3.0");
    check("nextVersion 1.2.3 major", nextVersion("1.2.3", "major"), "2.0.0");
    check("nextVersion 1.2.3 patch", nextVersion("1.2.3", "patch"), "1.2.4");
    check("nextVersion none", nextVersion("1.2.3", null), null);
    check("readCurrentVersion", readCurrentVersion('{"version": "1.0.0"}'), "1.0.0");

    const section = changelogSection("1.3.0", "2026-01-01", [
        "feat(pp): add reading skill",
        "fix: taiko combo",
        "docs: tidy",
        "chore: deps"
    ]);
    const expect = "## 1.3.0 - 2026-01-01\n\n### Features\n- **pp:** add reading skill\n\n### Bug fixes\n- taiko combo\n";
    check("changelogSection", section, expect);
    return ok ? 0 : 1;
}

const code = process.argv.includes("--self-test") ? selfTest() : await runCi();
process.exit(code);
