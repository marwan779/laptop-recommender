"""Pure domain helpers for evaluating chassis material mentions."""

from __future__ import annotations

import re

_NEGATED_METAL_RE = re.compile(
    r"(?i)\b(?:not|no|non[-\s]?|rather\s+than|instead\s+of|unlike|without|than)\s+"
    r"(?:an?\s+|all[-\s]?)?(?:metal|alumin(?:um|ium)|magnesium|alloy)\b"
)
_POSITIVE_METAL_RE = re.compile(r"(?i)\b(?:metal|alumin(?:um|ium)|magnesium|alloy)\b")


def has_positive_metal_mention(text: str) -> bool:
    """Return True when `text` mentions metal/aluminum/alloy outside negation or comparison."""
    cleaned = _NEGATED_METAL_RE.sub(" ", str(text or ""))
    return bool(_POSITIVE_METAL_RE.search(cleaned))
