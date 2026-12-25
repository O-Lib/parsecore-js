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

import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {GitHubClient} from "./github.ts";

const CONFIG_PATH = join(dirname(fileURLToPath(import.meta.url)), "config.json");
const MARKER = "<!-- parsecore-bot -->";

type CheckStatus = "pass" | "fail" | "warn" | "skip";

const STATUS_WORD: Record<CheckStatus, string> = {
    pass: "Pass",
    fail: "Fail",
    warn: "Warning",
    skip: "Skipped"
};

interface CheckConfig {
    enabled: boolean;
    blocking: boolean;
    pass: string;
    fail: string;
    skip?: string;
    pattern?: string;
    skip_marker?: string;
    warn_added_lines?: number;
}

interface BotConfig {
    bot_name: string;
    templates: {
        header: string;
        verdict_pass: string;
        verdict_fail: string;
        verdict_warn: string;
        footer: string;
    };
    checks: {
        title: CheckConfig;
        template: CheckConfig;
        parity: CheckConfig;
        docs: CheckConfig;
        comment_policy: CheckConfig;
        size: CheckConfig;
    };
}

interface Result {
    name: string;
    status: CheckStatus;
    blocking: boolean;
    message: string;
}

interface ChangedFile {
    filename: string;
    additions: number;
    patch: string | null;
}

const PUBLIC_SYMBOL = /^\+\s*export\s+(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(?:class|function|const|let|interface|type|enum)\s+([A-Za-z]\w*)/;

function titleCheck(cfg: CheckConfig, title: string): Result {
    const ok = new RegExp(cfg.pattern ?? "").test(title);
    return {
        name: "Conventional title",
        status: ok ? "pass" : "fail",
        blocking: cfg.blocking,
        message: ok ? cfg.pass : cfg.fail
    };
}

function templateCheck(cfg: CheckConfig, body: string): Result {
    const problems: string[] = [];
    const summary = body.match(/## Summary([\s\S]*?)(\n#|\n---|$)/);
    const text = (summary ? summary[1] : "").replace(/<!--[\s\S]*?-->/g, "");
    if (text.replace("Closes #", "").trim().length < 10) {
        problems.push("the summary is missing or too short");
    }
    if (!/- \[x\]/i.test(body)) {
        problems.push("no type of change is ticked");
    }
    const ok = problems.length === 0;
    return {
        name: "PR template",
        status: ok ? "pass" : "fail",
        blocking: cfg.blocking,
        message: ok ? cfg.pass : `${cfg.fail} (${problems.join(", ")})`
    };
}

function parityCheck(cfg: CheckConfig, body: string, files: ChangedFile[]): Result {
    const touchesPerf = files.some(
        f =>
            f.filename.endsWith(".ts") &&
            (f.filename.startsWith("src/Ruleset") ||
                f.filename.startsWith("src/Parse/") ||
                f.filename.startsWith("src/Utils/"))
    );
    if (!touchesPerf) {
        return {name: "Accuracy statement", status: "skip", blocking: false, message: cfg.skip ?? ""};
    }
    const section = body.match(/### Accuracy([\s\S]*?)(\n#|\n---|$)/);
    const text = (section ? section[1] : "").replace(/<!--[\s\S]*?-->/g, "").trim();
    const ok = text.length > 5 && !/^N\/?A\.?$/i.test(text);
    return {
        name: "Accuracy statement",
        status: ok ? "pass" : "fail",
        blocking: cfg.blocking,
        message: ok ? cfg.pass : cfg.fail
    };
}

function isPublicApi(filename: string): boolean {
    return filename.startsWith("src/") && filename.endsWith(".ts");
}

function addsPublicSymbol(patch: string | null): boolean {
    if (!patch) {
        return false;
    }
    for (const line of patch.split("\n")) {
        const match = line.match(PUBLIC_SYMBOL);
        if (match && !match[1].startsWith("_")) {
            return true;
        }
    }
    return false;
}

function docsCheck(cfg: CheckConfig, files: ChangedFile[]): Result {
    const touchesApi = files.some(f => isPublicApi(f.filename) && addsPublicSymbol(f.patch));
    if (!touchesApi) {
        return {name: "Docs update", status: "skip", blocking: false, message: cfg.skip ?? ""};
    }
    const hasDocs = files.some(
        f => f.filename.startsWith("docs/") || f.filename === "README.md" || f.filename.endsWith(".md")
    );
    return {
        name: "Docs update",
        status: hasDocs ? "pass" : "warn",
        blocking: false,
        message: hasDocs ? cfg.pass : cfg.fail
    };
}

function commentCheck(cfg: CheckConfig, body: string, files: ChangedFile[]): Result {
    const marker = cfg.skip_marker ?? "[skip-comment-check]";
    if (body.includes(marker)) {
        return {name: "Comment-free code", status: "skip", blocking: false, message: `Skipped via \`${marker}\`.`};
    }
    const offenders = new Set<string>();
    for (const f of files) {
        if (!f.filename.startsWith("src/") || !f.filename.endsWith(".ts") || !f.patch) {
            continue;
        }
        if (f.patch.split("\n").some(line => /^\+\s*\/\//.test(line))) {
            offenders.add(f.filename);
        }
    }
    const ok = offenders.size === 0;
    const listed = [...offenders].sort().map(name => `\`${name}\``).join(", ");
    return {
        name: "Comment-free code",
        status: ok ? "pass" : "fail",
        blocking: cfg.blocking,
        message: ok ? cfg.pass : `${cfg.fail} Files: ${listed}`
    };
}

function sizeCheck(cfg: CheckConfig, files: ChangedFile[]): Result {
    const added = files.reduce((sum, f) => sum + f.additions, 0);
    const limit = cfg.warn_added_lines ?? 800;
    const ok = added <= limit;
    return {
        name: "PR size",
        status: ok ? "pass" : "warn",
        blocking: false,
        message: ok
            ? `${cfg.pass} (+${added} lines)`
            : `${cfg.fail.replace("{limit}", String(limit))} (+${added} lines)`
    };
}

export function runChecks(cfg: BotConfig, title: string, body: string, files: ChangedFile[]): Result[] {
    const {checks} = cfg;
    const results: Result[] = [];
    if (checks.title.enabled) results.push(titleCheck(checks.title, title));
    if (checks.template.enabled) results.push(templateCheck(checks.template, body));
    if (checks.parity.enabled) results.push(parityCheck(checks.parity, body, files));
    if (checks.docs.enabled) results.push(docsCheck(checks.docs, files));
    if (checks.comment_policy.enabled) results.push(commentCheck(checks.comment_policy, body, files));
    if (checks.size.enabled) results.push(sizeCheck(checks.size, files));
    return results;
}

export function verdict(results: Result[]): "pass" | "warn" | "fail" {
    if (results.some(r => r.status === "fail" && r.blocking)) return "fail";
    if (results.some(r => r.status === "warn" || (r.status === "fail" && !r.blocking))) return "warn";
    return "pass";
}

export function renderComment(cfg: BotConfig, results: Result[]): string {
    const tpl = cfg.templates;
    const outcome = verdict(results);
    const verdictText = {fail: tpl.verdict_fail, warn: tpl.verdict_warn, pass: tpl.verdict_pass}[outcome];

    const rows = results
        .map(r => `| ${r.name} | ${STATUS_WORD[r.status]} | ${r.message.split("\n")[0]} |`)
        .join("\n");
    const fixes = results.filter(r => r.status === "fail");
    const fixBlock = fixes.length
        ? `\n\n### Required fixes\n\n${fixes.map(r => `- **${r.name}** ${r.message}`).join("\n")}`
        : "";

    return [
        MARKER,
        tpl.header.replace("{bot_name}", cfg.bot_name),
        "",
        verdictText,
        "",
        "| Check | Result | Notes |",
        "|---|---|---|",
        rows,
        fixBlock,
        tpl.footer
    ].join("\n");
}

function loadConfig(): BotConfig {
    return JSON.parse(readFileSync(CONFIG_PATH, "utf-8")) as BotConfig;
}

interface PullResponse {
    title: string;
    body: string | null;
}

interface FileResponse {
    filename: string;
    additions?: number;
    patch?: string;
}

interface CommentResponse {
    id: number;
    body?: string | null;
    user?: {type?: string} | null;
}

async function runCi(cfg: BotConfig): Promise<number> {
    const gh = GitHubClient.fromEnv();
    const prNumber = process.env.PR_NUMBER;
    if (!prNumber) {
        console.error("PR_NUMBER is required");
        return 2;
    }

    const pull = await gh.request<PullResponse>("GET", gh.repoPath(`/pulls/${prNumber}`));
    const rawFiles = await gh.paginate<FileResponse>(gh.repoPath(`/pulls/${prNumber}/files?per_page=100`));
    const files: ChangedFile[] = rawFiles.map(f => ({
        filename: f.filename,
        additions: f.additions ?? 0,
        patch: f.patch ?? null
    }));

    const results = runChecks(cfg, pull.title, pull.body ?? "", files);
    const comment = renderComment(cfg, results);

    const comments = await gh.paginate<CommentResponse>(gh.repoPath(`/issues/${prNumber}/comments?per_page=100`));
    const mine = comments.find(c => c.user?.type === "Bot" && (c.body ?? "").includes(MARKER));
    if (mine) {
        await gh.request("PATCH", gh.repoPath(`/issues/comments/${mine.id}`), {body: comment});
    } else {
        await gh.request("POST", gh.repoPath(`/issues/${prNumber}/comments`), {body: comment});
    }

    for (const r of results) {
        console.log(`${STATUS_WORD[r.status].padEnd(8)} ${r.name}`);
    }
    if (verdict(results) === "fail") {
        console.error("blocking checks failed");
        return 1;
    }
    return 0;
}

function selfTest(cfg: BotConfig): number {
    let ok = true;
    const check = (label: string, got: unknown, expected: unknown) => {
        const pass = JSON.stringify(got) === JSON.stringify(expected);
        if (!pass) ok = false;
        console.log(`  [${pass ? "ok" : "FAIL"}] ${label}: ${JSON.stringify(got)}`);
    };

    const good = runChecks(
        cfg,
        "docs(readme): document the beatmap encoder",
        "## Summary\nA real, sufficiently long summary.\n\n- [x] Documentation",
        [{filename: "README.md", additions: 10, patch: "+text"}]
    );
    check("clean PR verdict", verdict(good), "pass");

    const badTitle = runChecks(cfg, "made something better", "## Summary\nLong enough summary here.\n- [x] fix", []);
    check("bad title -> fail", verdict(badTitle), "fail");

    const noAccuracy = runChecks(
        cfg,
        "fix(pp): x",
        "## Summary\nLong enough summary here.\n- [x] fix\n### Accuracy\nN/A",
        [{filename: "src/RulesetOsu/Difficulty/Skills/Aim.ts", additions: 5, patch: "+x"}]
    );
    check(
        "calculation without accuracy note -> fail",
        noAccuracy.find(r => r.name === "Accuracy statement")?.status,
        "fail"
    );

    const commented = runChecks(
        cfg,
        "fix(pp): x",
        "## Summary\nLong enough summary here.\n- [x] fix\n### Accuracy\nChecked against the game over 34 beatmaps",
        [{filename: "src/RulesetOsu/Difficulty/Skills/Aim.ts", additions: 5, patch: "+// a comment"}]
    );
    check("added // comment -> no complaint", verdict(commented), "pass");

    const withAccuracy = runChecks(
        cfg,
        "fix(beatmap): x",
        "## Summary\nLong enough summary here.\n- [x] fix\n### Accuracy\nChecked against the game over 34 beatmaps",
        [{filename: "src/Parse/Decoder.ts", additions: 5, patch: "+x"}]
    );
    check(
        "decoder change with accuracy note -> pass",
        withAccuracy.find(r => r.name === "Accuracy statement")?.status,
        "pass"
    );

    const newApi = runChecks(
        cfg,
        "feat(pp): add public helper",
        "## Summary\nLong enough summary here.\n- [x] feat\n### Accuracy\nChecked against the game over 34 beatmaps",
        [{filename: "src/RulesetOsu/Difficulty/Skills/Aim.ts", additions: 5, patch: "+export function newHelper() {"}]
    );
    const docsRes = newApi.find(r => r.name === "Docs update");
    check(
        "new public symbol without docs -> warn (non-blocking)",
        [docsRes?.status, docsRes?.blocking, verdict(newApi)],
        ["warn", false, "warn"]
    );

    const internal = runChecks(
        cfg,
        "refactor(pp): tidy internals",
        "## Summary\nLong enough summary here.\n- [x] refactor\n### Accuracy\nChecked against the game over 34 beatmaps",
        [{filename: "src/RulesetOsu/Difficulty/Skills/Aim.ts", additions: 5, patch: "+    const x = 1;"}]
    );
    check("internal-only change -> docs skip", internal.find(r => r.name === "Docs update")?.status, "skip");

    const big = runChecks(cfg, "fix(pp): x", "## Summary\nLong enough summary here.\n- [x] fix", [
        {filename: "src/index.ts", additions: 5000, patch: null}
    ]);
    check(
        "oversized PR -> warn (non-blocking)",
        [big.find(r => r.name === "PR size")?.status, verdict(big)],
        ["warn", "warn"]
    );

    const text = renderComment(cfg, badTitle);
    const hasEmoji = [...text].some(ch => (ch.codePointAt(0) ?? 0) > 0x2600);
    check("comment is emoji-free", hasEmoji, false);
    return ok ? 0 : 1;
}

const cfg = loadConfig();
const code = process.argv.includes("--self-test") ? selfTest(cfg) : await runCi(cfg);
process.exit(code);
