# /// script
# requires-python = ">=3.11"
# dependencies = ["PyGithub==2.11.0"]
# ///
from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys

CHANGELOG_PATH = "CHANGELOG.md"
PACKAGE_PATH = "package.json"
LOCK_PATH = "package-lock.json"

_BUMP_RANK = {"major": 3, "minor": 2, "patch": 1}
_LABEL_BUMP = {
    "Semver: Major": "major",
    "Semver: Minor": "minor",
    "Semver: Patch": "patch",
}

_TYPE_HEADING = {
    "feat": "Features",
    "fix": "Bug fixes",
    "perf": "Performance",
}
_TITLE = re.compile(r"^(?P<type>[a-z]+)(?:\((?P<scope>[^)]*)\))?!?:\s*(?P<subject>.+)$")


def bump_from_labels(labels: list[str]) -> str | None:
    """Return the strongest release bump implied by a set of labels, or None."""
    bumps = [_LABEL_BUMP[name] for name in labels if name in _LABEL_BUMP]
    if not bumps:
        return None
    return max(bumps, key=lambda b: _BUMP_RANK[b])


def next_version(current: str, bump: str | None) -> str | None:
    """Apply a semver bump to ``major.minor.patch``. None bump -> None."""
    if bump is None:
        return None
    major, minor, patch = (int(part) for part in current.split("."))
    if bump == "major":
        return f"{major + 1}.0.0"
    if bump == "minor":
        return f"{major}.{minor + 1}.0"
    return f"{major}.{minor}.{patch + 1}"


def changelog_section(version: str, date: str, titles: list[str]) -> str:
    """Render one changelog section, grouping PR titles by Conventional type."""
    groups: dict[str, list[str]] = {}
    for title in titles:
        match = _TITLE.match(title.strip())
        if match is None:
            continue
        heading = _TYPE_HEADING.get(match.group("type"))
        if heading is None:
            continue
        scope = match.group("scope")
        subject = match.group("subject").strip().replace("@", "")
        prefix = f"**{scope}:** " if scope else ""
        groups.setdefault(heading, []).append(f"- {prefix}{subject}")

    lines = [f"## {version} - {date}", ""]
    for heading in ("Features", "Bug fixes", "Performance"):
        if heading in groups:
            lines.append(f"### {heading}")
            lines.extend(groups[heading])
            lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def _read_current_version(text: str) -> str:
    data = json.loads(text)
    version = data.get("version")
    if not isinstance(version, str) or not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError('no "version": "x.y.z" found in package.json')
    return version


def bump_package(text: str, version: str) -> str:
    """Replace the package version in package.json while preserving formatting."""
    return re.sub(r'("version"\s*:\s*)"\d+\.\d+\.\d+"', rf'\g<1>"{version}"', text, count=1)


def bump_lock(lock: str, version: str) -> str:
    """Replace the root package version (top-level and packages['']) in package-lock.json."""
    updated = re.sub(r'("version"\s*:\s*)"\d+\.\d+\.\d+"', rf'\g<1>"{version}"', lock, count=1)
    return re.sub(
        r'(""\s*:\s*\{[^{}]*?"version"\s*:\s*)"\d+\.\d+\.\d+"',
        rf'\g<1>"{version}"',
        updated,
        count=1,
    )


def _run_ci() -> int:
    """Compute the release and open/update its PR. Returns an exit code."""
    from github import Github, GithubException

    token = os.environ.get("GH_TOKEN") or os.environ["GITHUB_TOKEN"]
    repo = Github(token).get_repo(os.environ["GITHUB_REPOSITORY"])
    default_branch = repo.default_branch

    tags = list(repo.get_tags())
    since = tags[0].commit.commit.author.date if tags else None
    merged: list = []
    for pull in repo.get_pulls(state="closed", base=default_branch, sort="updated", direction="desc"):
        if pull.merged_at is None:
            continue
        if since is not None and pull.merged_at <= since:
            continue  # an old one can be near the top, because a new comment counts as an update
        merged.append(pull)

    labels = [name for pull in merged for name in (label.name for label in pull.labels)]
    bump = bump_from_labels(labels)
    if bump is None:
        print("nothing releasable merged since the last tag")
        return 0

    package_json = repo.get_contents(PACKAGE_PATH, ref=default_branch)
    package_text = package_json.decoded_content.decode()
    current = _read_current_version(package_text)
    version = next_version(current, bump)
    print(f"{len(merged)} merged PR(s), bump={bump}: {current} -> {version}")

    # Git can't create release/v1.1.0 next to a branch called release.
    branch = f"bot/release-v{version}"
    head_sha = repo.get_branch(default_branch).commit.sha
    try:
        repo.create_git_ref(f"refs/heads/{branch}", head_sha)
    except GithubException:
        repo.get_git_ref(f"heads/{branch}").edit(head_sha, force=True)

    _put(repo, PACKAGE_PATH, bump_package(package_text, version), branch, f"chore: bump version to {version}")

    try:
        lock = repo.get_contents(LOCK_PATH, ref=default_branch).decoded_content.decode()
        _put(repo, LOCK_PATH, bump_lock(lock, version), branch, f"chore: bump package-lock.json to {version}")
    except GithubException:
        pass

    today = dt.date.today().isoformat()
    section = changelog_section(version, today, [pull.title for pull in merged])
    try:
        existing = repo.get_contents(CHANGELOG_PATH, ref=branch)
        body = existing.decoded_content.decode()
    except GithubException:
        body = "# Changelog\n\n"
    if body.lstrip().startswith("# "):
        head, _, rest = body.partition("\n")
        merged_body = f"{head}\n\n{section}\n{rest.lstrip()}"
    else:
        merged_body = f"# Changelog\n\n{section}\n{body}"
    _put(repo, CHANGELOG_PATH, merged_body, branch, f"docs: changelog for {version}")

    title = f"release: v{version}"
    pr_body = (
        f"This gets version {version} ready: it updates the version number and the changelog.\n\n"
        f"After merging, publish a GitHub release with the tag `v{version}` to put it on npm.\n\n{section}"
    )
    existing_pr = list(repo.get_pulls(state="open", head=f"{repo.owner.login}:{branch}"))
    if existing_pr:
        existing_pr[0].edit(title=title, body=pr_body)
        print(f"updated {existing_pr[0].html_url}")
    else:
        pr = repo.create_pull(title=title, body=pr_body, base=default_branch, head=branch)
        pr.add_to_labels(_label_for(bump))
        print(f"opened {pr.html_url}")
    return 0


def _label_for(bump: str) -> str:
    return {"major": "Semver: Major", "minor": "Semver: Minor", "patch": "Semver: Patch"}[bump]


def _put(repo, path: str, content: str, branch: str, message: str) -> None:
    from github import GithubException

    try:
        current = repo.get_contents(path, ref=branch)
        repo.update_file(path, message, content, current.sha, branch=branch)
    except GithubException:
        repo.create_file(path, message, content, branch=branch)


_SELF_TEST = [
    (["Semver: Patch", "Semver: Minor"], "minor"),
    (["Semver: Major", "Semver: Patch"], "major"),
    (["Status: Confirmed"], None),
    ([], None),
]


def _self_test() -> int:
    ok = True

    def check(label, got, expected):
        nonlocal ok
        if got != expected:
            ok = False
        print(f"  [{'ok' if got == expected else 'FAIL'}] {label}: {got!r}")

    for labels, expected in _SELF_TEST:
        check(f"bump_from_labels({labels})", bump_from_labels(labels), expected)
    check("next_version 1.2.3 minor", next_version("1.2.3", "minor"), "1.3.0")
    check("next_version 1.2.3 major", next_version("1.2.3", "major"), "2.0.0")
    check("next_version 1.2.3 patch", next_version("1.2.3", "patch"), "1.2.4")
    check("next_version none", next_version("1.2.3", None), None)

    pkg = '{\n  "name": "parsecore-js",\n  "version": "2.0.0"\n}\n'
    check("read_current_version", _read_current_version(pkg), "2.0.0")
    check("bump_package", bump_package(pkg, "2.1.0"), pkg.replace("2.0.0", "2.1.0"))

    lock = (
        '{\n  "name": "parsecore-js",\n  "version": "2.0.0",\n  "lockfileVersion": 3,\n'
        '  "packages": {\n    "": {\n      "name": "parsecore-js",\n      "version": "2.0.0"\n    },\n'
        '    "node_modules/other": {\n      "version": "1.0.0"\n    }\n  }\n}\n'
    )
    bumped_lock = bump_lock(lock, "2.1.0")
    check("bump_lock updates root + packages['']", bumped_lock.count('"2.1.0"'), 2)
    check("bump_lock preserves dependency version", '"1.0.0"' in bumped_lock, True)

    section = changelog_section(
        "1.3.0", "2026-01-01",
        ["feat(pp): add reading skill", "fix: taiko combo", "docs: tidy", "chore: deps"],
    )
    expect = (
        "## 1.3.0 - 2026-01-01\n\n"
        "### Features\n- **pp:** add reading skill\n\n"
        "### Bug fixes\n- taiko combo\n"
    )
    check("changelog_section", section, expect)
    return 0 if ok else 1


def main() -> int:
    if "--self-test" in sys.argv:
        return _self_test()
    return _run_ci()


if __name__ == "__main__":
    raise SystemExit(main())