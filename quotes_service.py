"""Domain service for loading, filtering, and selecting famous quotes."""

from __future__ import annotations

import json
import random
from collections import Counter
from pathlib import Path
from typing import Any


class QuoteService:
    """In-memory store and query engine for curated quotes."""

    def __init__(self, quotes: list[dict[str, Any]]) -> None:
        self._quotes: tuple[dict[str, Any], ...] = tuple(
            {
                "id": int(item["id"]),
                "text": str(item["text"]).strip(),
                "author": str(item["author"]).strip(),
                "categories": [str(cat).strip() for cat in item["categories"] if str(cat).strip()],
            }
            for item in quotes
        )

    @classmethod
    def load_from_file(cls, path: Path) -> "QuoteService":
        """Load quotes from a JSON file and validate the basic structure."""
        with path.open("r", encoding="utf-8") as fh:
            raw = json.load(fh)
        if not isinstance(raw, list):
            raise ValueError("Quotes dataset must be a JSON array.")
        return cls(raw)

    @property
    def total_quotes(self) -> int:
        return len(self._quotes)

    def filter_quotes(
        self,
        author: str | None = None,
        categories: list[str] | None = None,
    ) -> list[dict[str, Any]]:
        """Filter quotes by author substring and/or category union (OR across categories)."""
        author_query = (author or "").strip().casefold()
        normalized_categories = {
            cat.strip().casefold()
            for cat in (categories or [])
            if cat and cat.strip()
        }

        results: list[dict[str, Any]] = []
        for quote in self._quotes:
            if author_query and author_query not in quote["author"].casefold():
                continue
            if normalized_categories:
                quote_cats = {cat.casefold() for cat in quote["categories"]}
                if not (quote_cats & normalized_categories):
                    continue
            results.append(quote)
        return results

    def random_quote(
        self,
        author: str | None = None,
        categories: list[str] | None = None,
        exclude_id: int | None = None,
    ) -> tuple[dict[str, Any] | None, int]:
        """Return a random matching quote and the total number of matching quotes.

        When exclude_id is provided and more than one quote matches, that ID is
        excluded so consecutive random requests surface a fresh quote.
        """
        matches = self.filter_quotes(author=author, categories=categories)
        matching_count = len(matches)
        if matching_count == 0:
            return None, 0

        pool = matches
        if exclude_id is not None and matching_count > 1:
            filtered_pool = [q for q in matches if q["id"] != exclude_id]
            if filtered_pool:
                pool = filtered_pool

        return random.choice(pool), matching_count

    def get_metadata(self) -> dict[str, Any]:
        """Return aggregate metadata: total count, sorted categories, and sorted authors."""
        category_counts: Counter[str] = Counter()
        author_counts: Counter[str] = Counter()

        for quote in self._quotes:
            author_counts[quote["author"]] += 1
            for cat in quote["categories"]:
                category_counts[cat] += 1

        return {
            "total_quotes": self.total_quotes,
            "categories": [
                {"name": name, "count": count}
                for name, count in sorted(category_counts.items(), key=lambda item: item[0].casefold())
            ],
            "authors": [
                {"name": name, "count": count}
                for name, count in sorted(author_counts.items(), key=lambda item: item[0].casefold())
            ],
        }
