"""Pure domain path confinement helpers for ai-recommender-service."""

from __future__ import annotations

from pathlib import Path

_BLOCKED_TOP_LEVEL = frozenset({"app", "tests", "scripts", "dockerfile", "requirements.txt"})


def resolve_confined_json_path(user_path: str, base_dir: Path) -> Path:
    """Resolve a JSON artifact path strictly inside `base_dir`, blocking traversal and code/env files."""
    raw = (user_path or "").strip()
    if not raw or "\x00" in raw:
        raise ValueError("File path cannot be empty.")

    candidate = Path(raw)
    if candidate.is_absolute():
        raise ValueError("Absolute file paths are not permitted.")

    base = base_dir.resolve()
    resolved = (base / candidate).resolve()
    if not resolved.is_relative_to(base):
        raise ValueError("File path escapes the approved service directory.")

    rel_parts = resolved.relative_to(base).parts
    if not rel_parts:
        raise ValueError("File path must point to a JSON file.")
    if rel_parts[0].lower() in _BLOCKED_TOP_LEVEL or any(p.startswith(".env") for p in rel_parts):
        raise ValueError("Access to application source or environment files is not permitted.")
    if resolved.suffix.lower() != ".json":
        raise ValueError("Only .json artifact files are permitted.")

    return resolved


def resolve_confined_chroma_dir(user_dir: str, base_dir: Path) -> Path:
    """Resolve a ChromaDB directory path strictly inside `base_dir`."""
    raw = (user_dir or "").strip()
    if not raw or "\x00" in raw:
        raise ValueError("Chroma directory path cannot be empty.")

    candidate = Path(raw)
    if candidate.is_absolute():
        raise ValueError("Absolute Chroma directory paths are not permitted.")

    base = base_dir.resolve()
    resolved = (base / candidate).resolve()
    if not resolved.is_relative_to(base) or resolved == base:
        raise ValueError("Chroma directory must reside in a subdirectory of the service root.")

    rel_parts = resolved.relative_to(base).parts
    if rel_parts[0].lower() in _BLOCKED_TOP_LEVEL or any(p.startswith(".env") for p in rel_parts):
        raise ValueError("Chroma directory cannot target application source or environment paths.")

    return resolved
