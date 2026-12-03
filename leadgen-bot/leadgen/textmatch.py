"""Word-boundary keyword matching, so 'ai' does not match 'retail' or 'sustainable'."""
from __future__ import annotations

import re
from functools import lru_cache


@lru_cache(maxsize=2048)
def _pattern(keyword: str) -> re.Pattern:
    return re.compile(r"(?<![a-z0-9])" + re.escape(keyword.lower()) + r"(?![a-z0-9])")


def any_keyword(blob: str, keywords) -> bool:
    blob = blob.lower()
    return any(_pattern(k).search(blob) for k in keywords if k)


def first_keyword(blob: str, keywords):
    blob = blob.lower()
    for k in keywords:
        if k and _pattern(k).search(blob):
            return k
    return None
