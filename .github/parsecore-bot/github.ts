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

import {existsSync, readFileSync} from "node:fs";

export class GitHubError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(`GitHub API ${status}: ${message}`);
        this.name = "GitHubError";
        this.status = status;
    }
}

export class GitHubClient {
    private readonly token: string;
    private readonly apiUrl: string;
    readonly repo: string;

    constructor(token: string, repo: string, apiUrl = process.env.GITHUB_API_URL || "https://api.github.com") {
        this.token = token;
        this.repo = repo;
        this.apiUrl = apiUrl.replace(/\/$/, "");
    }

    static fromEnv(): GitHubClient {
        const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
        const repo = process.env.GITHUB_REPOSITORY;
        if (!token || !repo) {
            throw new Error("GH_TOKEN (or GITHUB_TOKEN) and GITHUB_REPOSITORY are required");
        }
        return new GitHubClient(token, repo);
    }

    async request<T>(method: string, path: string, body?: unknown): Promise<T> {
        const url = path.startsWith("http") ? path : `${this.apiUrl}${path}`;
        const response = await fetch(url, {
            method,
            headers: {
                Accept: "application/vnd.github+json",
                Authorization: `Bearer ${this.token}`,
                "X-GitHub-Api-Version": "2022-11-28",
                ...(body !== undefined ? {"Content-Type": "application/json"} : {})
            },
            body: body !== undefined ? JSON.stringify(body) : undefined
        });

        if (!response.ok) {
            const text = await response.text();
            throw new GitHubError(response.status, text);
        }
        if (response.status === 204) {
            return undefined as T;
        }
        return (await response.json()) as T;
    }

    async paginate<T>(path: string): Promise<T[]> {
        const items: T[] = [];
        let nextUrl: string | null = path.startsWith("http") ? path : `${this.apiUrl}${path}`;
        while (nextUrl) {
            const response: Response = await fetch(nextUrl, {
                headers: {
                    Accept: "application/vnd.github+json",
                    Authorization: `Bearer ${this.token}`,
                    "X-GitHub-Api-Version": "2022-11-28"
                }
            });
            if (!response.ok) {
                throw new GitHubError(response.status, await response.text());
            }
            const page = (await response.json()) as T[];
            items.push(...page);
            const link = response.headers.get("link") || "";
            const match = link.match(/<([^>]+)>;\s*rel="next"/);
            nextUrl = match ? match[1] : null;
        }
        return items;
    }

    repoPath(suffix: string): string {
        return `/repos/${this.repo}${suffix}`;
    }
}

export function readEventPayload(): Record<string, unknown> {
    const path = process.env.GITHUB_EVENT_PATH;
    if (!path || !existsSync(path)) {
        return {};
    }
    return JSON.parse(readFileSync(path, "utf-8")) as Record<string, unknown>;
}
