"""Which commit this connector process was started from (day 22, D-308).

Read ONCE, when the module is first imported, so `/health` answers what this
process loaded - not what the tree says now. That difference is the whole point:
twice a session believed new code was running in a process that had started
before it.

Plain file reads of `.git`, the same rules as the journal server's
`server/build-id.ts`: no subprocess (the guard allows exactly one, in
terminal_process.py), and None when it cannot tell rather than a guess. A dirty
tree is not reported - that needs `git status`.
"""

from __future__ import annotations

from pathlib import Path


def _is_sha(text: str) -> bool:
    # A plain character check, not a regex: the read-only guard's R4 refuses the
    # name of the regex module's pattern builder, and the fix is the code, never
    # the rule (D-240).
    return len(text) == 40 and all(c in "0123456789abcdef" for c in text)

# connector/src/hamrah_journal_connector/build_info.py -> the repository root.
REPO_ROOT = Path(__file__).resolve().parents[3]


def read_git_commit(repo_root: Path) -> str | None:
    """The commit HEAD names in repo_root, or None."""
    try:
        git_dir = _git_dir(repo_root)
        if git_dir is None:
            return None
        head = (git_dir / "HEAD").read_text(encoding="utf-8").strip()
        if _is_sha(head):
            return head
        if not head.startswith("ref: "):
            return None
        return _read_ref(_common_dir(git_dir), head[len("ref: "):])
    except OSError:
        return None


def _git_dir(repo_root: Path) -> Path | None:
    dot_git = repo_root / ".git"
    if dot_git.is_dir():
        return dot_git
    if dot_git.is_file():
        text = dot_git.read_text(encoding="utf-8").strip()
        if text.startswith("gitdir: "):
            return (repo_root / text[len("gitdir: "):]).resolve()
    return None


def _common_dir(git_dir: Path) -> Path:
    pointer = git_dir / "commondir"
    if pointer.is_file():
        return (git_dir / pointer.read_text(encoding="utf-8").strip()).resolve()
    return git_dir


def _read_ref(directory: Path, ref: str) -> str | None:
    loose = directory / ref
    if loose.is_file():
        sha = loose.read_text(encoding="utf-8").strip()
        return sha if _is_sha(sha) else None
    packed = directory / "packed-refs"
    if not packed.is_file():
        return None
    for line in packed.read_text(encoding="utf-8").splitlines():
        parts = line.split(" ")
        if len(parts) == 2 and parts[1] == ref and _is_sha(parts[0]):
            return parts[0]
    return None


COMMIT = read_git_commit(REPO_ROOT)
