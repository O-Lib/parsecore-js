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

const START = "<!-- contributors:start -->";
const END = "<!-- contributors:end -->";
const PER_ROW = 7;
const BRANCH = "bot/contributors";

export type ContributorTuple = [login: string, avatarUrl: string, profileUrl: string];

export function renderGrid(contributors: ContributorTuple[], perRow = PER_ROW): string {
    if (contributors.length === 0) {
        return "<p>No contributors yet.</p>";
    }
    const cells = contributors.map(
        ([login, avatar, url]) =>
            `<td align="center"><a href="${url}">` +
            `<img src="${avatar}?s=100" width="80" height="80" alt="${login}" />` +
            `<br /><sub><b>${login}</b></sub></a></td>`
    );
    const rows: string[] = [];
    for (let i = 0; i < cells.length; i += perRow) {
        rows.push(`  <tr>\n    ${cells.slice(i, i + perRow).join("\n    ")}\n  </tr>`);
    }
    return `<table>\n${rows.join("\n")}\n</table>`;
}

export function replaceSection(readme: string, inner: string): string {
    const escapedStart = START.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const escapedEnd = END.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`${escapedStart}[\\s\\S]*?${escapedEnd}`);
    return readme.replace(pattern, `${START}\n${inner}\n${END}`);
}

interface RepoResponse {
    default_branch: string;
}

interface ContributorResponse {
    login: string;
    avatar_url: string;
    html_url: string;
    type: string;
}

interface ContentResponse {
    content: string;
    sha: string;
}

interface BranchResponse {
    commit: {sha: string};
}

async function runCi(): Promise<number> {
    const gh = GitHubClient.fromEnv();
    const repoInfo = await gh.request<RepoResponse>("GET", gh.repoPath(""));
    const base = repoInfo.default_branch;

    const rawContributors = await gh.paginate<ContributorResponse>(gh.repoPath("/contributors?per_page=100"));
    const people: ContributorTuple[] = rawContributors
        .filter(c => c.type !== "Bot" && !c.login.includes("[bot]"))
        .map(c => [c.login, c.avatar_url, c.html_url]);
    const grid = renderGrid(people);

    const readmeFile = await gh.request<ContentResponse>(
        "GET",
        gh.repoPath(`/contents/README.md?ref=${encodeURIComponent(base)}`)
    );
    const current = Buffer.from(readmeFile.content, "base64").toString("utf-8");
    if (!current.includes(START)) {
        console.log("no contributor markers in README; nothing to do");
        return 0;
    }
    const updated = replaceSection(current, grid);
    if (updated === current) {
        console.log("contributors list already up to date");
        return 0;
    }

    const baseBranch = await gh.request<BranchResponse>("GET", gh.repoPath(`/branches/${encodeURIComponent(base)}`));
    const baseSha = baseBranch.commit.sha;
    try {
        await gh.request("PATCH", gh.repoPath(`/git/refs/heads/${BRANCH}`), {sha: baseSha, force: true});
    } catch (err) {
        if (err instanceof GitHubError && (err.status === 404 || err.status === 422)) {
            await gh.request("POST", gh.repoPath("/git/refs"), {ref: `refs/heads/${BRANCH}`, sha: baseSha});
        } else {
            throw err;
        }
    }

    const branchFile = await gh.request<ContentResponse>(
        "GET",
        gh.repoPath(`/contents/README.md?ref=${encodeURIComponent(BRANCH)}`)
    );
    await gh.request("PUT", gh.repoPath("/contents/README.md"), {
        message: "docs: update the contributors list",
        content: Buffer.from(updated, "utf-8").toString("base64"),
        sha: branchFile.sha,
        branch: BRANCH
    });

    const owner = gh.repo.split("/")[0];
    const existing = await gh.request<Array<{number: number}>>(
        "GET",
        gh.repoPath(`/pulls?state=open&head=${encodeURIComponent(`${owner}:${BRANCH}`)}&base=${encodeURIComponent(base)}`)
    );
    if (existing.length === 0) {
        await gh.request("POST", gh.repoPath("/pulls"), {
            title: "docs: update the contributors list",
            body: "Automated refresh of the contributors grid in the README.",
            head: BRANCH,
            base
        });
        console.log("opened contributors pull request");
    } else {
        console.log("contributors pull request already open; refreshed its branch");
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

    const empty = renderGrid([]);
    check("empty grid placeholder", empty.includes("No contributors yet"), true);

    const grid = renderGrid([["octocat", "https://avatars/1", "https://github.com/octocat"]], 7);
    check("grid links the profile", grid.includes("https://github.com/octocat"), true);
    check("grid shows the login", grid.includes("<b>octocat</b>"), true);
    check("grid is emoji-free", [...grid].some(c => (c.codePointAt(0) ?? 0) > 0x2600), false);

    const readme = `before\n${START}\nOLD\n${END}\nafter`;
    const out = replaceSection(readme, "NEW");
    check("replaces only between markers", out, `before\n${START}\nNEW\n${END}\nafter`);
    check("keeps surrounding text", out.startsWith("before") && out.endsWith("after"), true);

    const rows = renderGrid(
        Array.from({length: 8}, (_, i) => [`u${i}`, "a", "https://github.com/u"] as ContributorTuple),
        7
    );
    check("wraps into two rows", (rows.match(/<tr>/g) ?? []).length, 2);
    return ok ? 0 : 1;
}

const code = process.argv.includes("--self-test") ? selfTest() : await runCi();
process.exit(code);
