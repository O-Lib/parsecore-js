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

const TRIAGE_LABEL = "Status: Needs Triage";

const TYPE_BY_PREFIX: Record<string, string> = {
    feat: "Type: Feature",
    fix: "Type: Bug",
    docs: "Type: Docs",
    style: "Type: Refactor",
    refactor: "Type: Refactor",
    perf: "Type: Performance",
    test: "Type: Test",
    chore: "Type: Chore",
    revert: "Type: Revert"
};

const SCOPE_RULES: Array<[RegExp, string]> = [
    [/^src\/Parse\//, "Scope: Beatmap"],
    [/^src\/Ruleset\w*\/Mods\//, "Scope: Mods"],
    [/^src\/Ruleset\w*\/Difficulty\//, "Scope: PP"],
    [/^src\/Ruleset\w*\/Score\//, "Scope: Scoring"],
    [/^src\/Ruleset\w*\/(?!Difficulty\/|Mods\/|Score\/)/, "Scope: Rulesets"],
    [/^src\/(?:Interfaces|Enums)\//, "Scope: Typing"],
    [/^\.github\//, "Scope: CI"],
    [/^(?:package(?:-lock)?\.json|tsconfig\.json|biome\.json|vitest\.config\.ts)$/, "Scope: Packaging"],
    [/\.md$/i, "Type: Docs"]
];

const TITLE_RE = /^(\w+)(\([^)]*\))?(!)?:/;

const DRAFT_LABEL = "PR: Draft";
const READY_LABEL = "PR: Ready For Review";

const PA_LABELS = [
    "PA: Pending All Reviewers",
    "PA: Pending One Reviewer",
    "PA: Awaiting Author",
    "PA: Awaiting CI",
    "PA: Reviewer Assigned",
    "PA: Under Review",
    "PA: Second Opinion Needed",
    "PR: Approved",
    "PR: Changes Requested"
];

export function contentLabels(title: string, isDraft: boolean, filenames: string[]): Set<string> {
    const labels = new Set<string>();
    const match = title.trim().match(TITLE_RE);
    if (match) {
        const mapped = TYPE_BY_PREFIX[match[1].toLowerCase()];
        if (mapped) labels.add(mapped);
        if (match[3] === "!") labels.add("Breaking Change");
    }
    for (const name of filenames) {
        for (const [pattern, label] of SCOPE_RULES) {
            if (pattern.test(name)) {
                labels.add(label);
            }
        }
    }
    labels.add(isDraft ? DRAFT_LABEL : READY_LABEL);
    return labels;
}

export function openReviewUpdate(
    current: Set<string>,
    isDraft: boolean,
    reviewStates: string[],
    requestedReviewers: number
): [string[], string[]] {
    if (isDraft) {
        return [[], []];
    }

    const approved = reviewStates.filter(s => s === "APPROVED").length;
    const changes = reviewStates.filter(s => s === "CHANGES_REQUESTED").length;
    const totalReviewers = reviewStates.length + requestedReviewers;

    const add = new Set<string>();
    if (changes > 0) {
        add.add("PA: Awaiting Author");
        add.add("PR: Changes Requested");
    } else if (totalReviewers === 0) {
        add.add("PA: Second Opinion Needed");
    } else if (requestedReviewers > 0 && reviewStates.length === 0) {
        add.add("PA: Pending All Reviewers");
        add.add("PA: Reviewer Assigned");
    } else if (requestedReviewers > 0 && approved > 0) {
        add.add("PA: Pending One Reviewer");
        add.add("PA: Under Review");
    } else if (requestedReviewers === 0 && approved > 0) {
        add.add("PR: Approved");
    } else if (reviewStates.length > 0) {
        add.add("PA: Under Review");
    }

    const remove = PA_LABELS.filter(label => current.has(label) && !add.has(label));
    const toAdd = [...add].filter(label => !current.has(label)).sort();
    return [toAdd, remove];
}

export function closedReviewUpdate(current: Set<string>, merged: boolean): [string[], string[]] {
    const remove = [
        ...PA_LABELS.filter(label => current.has(label)),
        ...[READY_LABEL, DRAFT_LABEL].filter(label => current.has(label))
    ];
    const toAdd = [merged ? "PR: Merged" : "PR: Closed Without Merge"];
    return [toAdd, remove];
}

interface LabelObj {
    name: string;
}

interface PullResponse {
    number: number;
    title: string;
    state: string;
    draft: boolean;
    merged: boolean;
    labels: LabelObj[];
    requested_reviewers?: Array<{login: string}>;
}

interface ReviewResponse {
    state: string;
    user?: {login: string} | null;
}

async function applyLabels(gh: GitHubClient, issueNumber: number, add: string[], remove: string[]): Promise<void> {
    for (const label of remove) {
        try {
            await gh.request("DELETE", gh.repoPath(`/issues/${issueNumber}/labels/${encodeURIComponent(label)}`));
        } catch {
            // Label may already have been removed
        }
    }
    if (add.length > 0) {
        await gh.request("POST", gh.repoPath(`/issues/${issueNumber}/labels`), {labels: add});
    }
}

async function runCi(): Promise<number> {
    const eventName = process.env.GITHUB_EVENT_NAME ?? "";
    const payload = readEventPayload();
    const gh = GitHubClient.fromEnv();

    if (eventName === "issues") {
        if (payload.action !== "opened") {
            console.log("issue event ignored:", payload.action);
            return 0;
        }
        const issue = payload.issue as {number: number; labels?: LabelObj[]} | undefined;
        if (!issue) return 0;
        const current = new Set((issue.labels ?? []).map(l => l.name));
        if (!current.has(TRIAGE_LABEL)) {
            await applyLabels(gh, issue.number, [TRIAGE_LABEL], []);
            console.log("added", TRIAGE_LABEL);
        }
        return 0;
    }

    const prPayload =
        (payload.pull_request as {number: number} | undefined) ??
        ((payload.review as {pull_request?: {number: number}} | undefined)?.pull_request);
    if (!prPayload) {
        console.log("no pull request in payload; nothing to do");
        return 0;
    }

    const pull = await gh.request<PullResponse>("GET", gh.repoPath(`/pulls/${prPayload.number}`));
    const current = new Set(pull.labels.map(l => l.name));
    const add = new Set<string>();
    const remove = new Set<string>();

    if (pull.state === "closed") {
        const [cAdd, cRemove] = closedReviewUpdate(current, Boolean(pull.merged));
        for (const l of cAdd) add.add(l);
        for (const l of cRemove) remove.add(l);
    } else {
        const files = await gh.paginate<{filename: string}>(gh.repoPath(`/pulls/${pull.number}/files?per_page=100`));
        const wanted = contentLabels(
            pull.title,
            pull.draft,
            files.map(f => f.filename)
        );
        const exclusive = pull.draft ? READY_LABEL : DRAFT_LABEL;
        if (current.has(exclusive)) remove.add(exclusive);
        for (const l of wanted) {
            if (!current.has(l)) add.add(l);
        }

        const reviews = await gh.paginate<ReviewResponse>(gh.repoPath(`/pulls/${pull.number}/reviews?per_page=100`));
        const states = new Map<string, string>();
        for (const review of reviews) {
            if (review.state === "COMMENTED" || !review.user) continue;
            states.set(review.user.login, review.state);
        }
        const requested = pull.draft ? 0 : (pull.requested_reviewers?.length ?? 0);
        const [rAdd, rRemove] = openReviewUpdate(current, pull.draft, [...states.values()], requested);
        for (const l of rAdd) add.add(l);
        for (const l of rRemove) remove.add(l);
    }

    for (const l of add) remove.delete(l);
    const sortedAdd = [...add].sort();
    const sortedRemove = [...remove].sort();
    await applyLabels(gh, pull.number, sortedAdd, sortedRemove);
    console.log("added:", sortedAdd.length ? sortedAdd : "none");
    console.log("removed:", sortedRemove.length ? sortedRemove : "none");
    return 0;
}

function selfTest(): number {
    let ok = true;
    const check = (label: string, got: unknown, expected: unknown) => {
        const norm = (v: unknown) => (v instanceof Set ? [...v].sort() : v);
        const pass = JSON.stringify(norm(got)) === JSON.stringify(norm(expected));
        if (!pass) ok = false;
        console.log(`  [${pass ? "ok" : "FAIL"}] ${label}: ${JSON.stringify(norm(got))}`);
    };

    check(
        "feat + perf path -> feature, scope pp, ready",
        contentLabels("feat(pp): add reading skill", false, ["src/RulesetOsu/Difficulty/Skills/Aim.ts"]),
        new Set(["Type: Feature", "Scope: PP", "PR: Ready For Review"])
    );
    check(
        "breaking draft + md -> breaking, docs, draft",
        contentLabels("fix!: drop legacy path", true, ["README.md"]),
        new Set(["Type: Bug", "Breaking Change", "Type: Docs", "PR: Draft"])
    );
    check(
        "no requested reviewers, no reviews -> second opinion",
        openReviewUpdate(new Set(), false, [], 0),
        [["PA: Second Opinion Needed"], []]
    );
    check(
        "reviewer requested, no reviews yet -> pending all",
        openReviewUpdate(new Set(), false, [], 2),
        [["PA: Pending All Reviewers", "PA: Reviewer Assigned"], []]
    );
    check(
        "changes requested -> awaiting author, drops stale pending",
        openReviewUpdate(new Set(["PA: Pending All Reviewers"]), false, ["CHANGES_REQUESTED"], 0),
        [["PA: Awaiting Author", "PR: Changes Requested"], ["PA: Pending All Reviewers"]]
    );
    check("draft -> no review labels", openReviewUpdate(new Set(), true, ["APPROVED"], 0), [[], []]);
    check(
        "merged close -> PR: Merged, clears pending",
        closedReviewUpdate(new Set(["PA: Under Review", "PR: Ready For Review"]), true),
        [["PR: Merged"], ["PA: Under Review", "PR: Ready For Review"]]
    );
    check(
        "approved, none requested -> PR: Approved",
        openReviewUpdate(new Set(), false, ["APPROVED"], 0),
        [["PR: Approved"], []]
    );
    return ok ? 0 : 1;
}

const code = process.argv.includes("--self-test") ? selfTest() : await runCi();
process.exit(code);
