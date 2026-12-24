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

import {GitHubClient, readEventPayload} from "./github.ts";

const MARKER = "<!-- parsecore-bot:welcome -->";
const MAINTAINERS = ["DevilPedrow"];
const FIRST_TIME = new Set(["FIRST_TIME_CONTRIBUTOR", "FIRST_TIMER", "NONE"]);
const GREET_ACTIONS = new Set(["opened", "reopened", "ready_for_review"]);

export function renderWelcome(
    author: string,
    isFirstTime: boolean,
    reviewers: string[],
    maintainers: string[],
    contributingUrl: string
): string {
    const opening = isFirstTime
        ? `Welcome, @${author}, and thank you for your first contribution to parsecore-js.`
        : `Thank you for the contribution, @${author}.`;

    const who = reviewers.length > 0 ? reviewers : maintainers;
    const mention = who.map(name => `@${name}`).join(", ");
    const reviewLine =
        reviewers.length > 0
            ? `The requested reviewers (${mention}) will look at this shortly.`
            : `${mention} will review this shortly.`;

    return [
        MARKER,
        "## Thanks for your pull request",
        "",
        opening,
        "",
        "The automated checks run on every push; their result appears in a " +
            "separate review comment below. A maintainer then goes through the " +
            "change by hand, so please allow a little time for a human review.",
        "",
        reviewLine,
        "",
        "While you wait, please make sure the checklist in the pull request " +
            `template is complete. Our contribution guide is in [CONTRIBUTING.md](${contributingUrl}).`
    ].join("\n");
}

interface PullResponse {
    number: number;
    user?: {login: string} | null;
    requested_reviewers?: Array<{login: string}>;
}

interface CommentResponse {
    id: number;
    body?: string | null;
    user?: {type?: string} | null;
}

async function runCi(): Promise<number> {
    const payload = readEventPayload();
    const action = typeof payload.action === "string" ? payload.action : "";
    if (action && !GREET_ACTIONS.has(action)) {
        console.log("welcome skipped for action:", action);
        return 0;
    }

    const prPayload = payload.pull_request as {number: number; author_association?: string} | undefined;
    if (!prPayload) {
        console.log("no pull request in payload; nothing to do");
        return 0;
    }

    const gh = GitHubClient.fromEnv();
    const pull = await gh.request<PullResponse>("GET", gh.repoPath(`/pulls/${prPayload.number}`));

    const author = pull.user?.login ?? "there";
    const association = (prPayload.author_association ?? "").toUpperCase();
    const isFirstTime = FIRST_TIME.has(association);
    const reviewers = (pull.requested_reviewers ?? []).map(r => r.login);
    const server = process.env.GITHUB_SERVER_URL || "https://github.com";
    const contributingUrl = `${server}/${gh.repo}/blob/master/CONTRIBUTING.md`;
    const body = renderWelcome(author, isFirstTime, reviewers, MAINTAINERS, contributingUrl);

    const comments = await gh.paginate<CommentResponse>(gh.repoPath(`/issues/${pull.number}/comments?per_page=100`));
    const mine = comments.find(c => c.user?.type === "Bot" && (c.body ?? "").includes(MARKER));
    if (mine) {
        await gh.request("PATCH", gh.repoPath(`/issues/comments/${mine.id}`), {body});
        console.log("welcome comment updated");
    } else {
        await gh.request("POST", gh.repoPath(`/issues/${pull.number}/comments`), {body});
        console.log("welcome comment posted");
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

    const url = "https://github.com/O-Lib/parsecore-js/blob/master/CONTRIBUTING.md";
    const first = renderWelcome("octocat", true, [], MAINTAINERS, url);
    check("first-timer is welcomed", first.includes("first contribution"), true);
    check("names maintainers when none requested", first.includes("@DevilPedrow"), true);
    check("links the contribution guide", first.includes(url), true);

    const repeat = renderWelcome("octocat", false, ["reviewer1"], MAINTAINERS, url);
    check("returning contributor greeting", repeat.includes("Thank you for the contribution"), true);
    check("pings requested reviewer", repeat.includes("@reviewer1"), true);
    check("does not name unrequested maintainer", !repeat.includes("@DevilPedrow"), true);

    const hasEmoji = [...first].some(ch => (ch.codePointAt(0) ?? 0) > 0x2600);
    check("comment is emoji-free", hasEmoji, false);
    check("carries the sticky marker", first.startsWith(MARKER), true);
    return ok ? 0 : 1;
}

const code = process.argv.includes("--self-test") ? selfTest() : await runCi();
process.exit(code);
