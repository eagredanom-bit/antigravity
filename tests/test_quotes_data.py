"""Dataset integrity tests for data/quotes.json."""

from __future__ import annotations

import json
from pathlib import Path

DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "quotes.json"

EXPECTED_CATEGORIES = {
    "Science & Technology",
    "Philosophy & Wisdom",
    "Creativity & Art",
    "Leadership & Action",
    "Perseverance & Courage",
    "Literature & Language",
    "Humor & Wit",
    "Life & Happiness",
}


def _load_quotes() -> list[dict]:
    with DATA_PATH.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def test_dataset_has_exact_count_of_100() -> None:
    quotes = _load_quotes()
    assert isinstance(quotes, list)
    assert len(quotes) == 100


def test_sequential_unique_ids() -> None:
    quotes = _load_quotes()
    ids = [q["id"] for q in quotes]
    assert ids == list(range(1, 101))


def test_every_quote_has_valid_required_fields() -> None:
    quotes = _load_quotes()
    for quote in quotes:
        assert isinstance(quote["text"], str) and quote["text"].strip()
        assert isinstance(quote["author"], str) and quote["author"].strip()
        assert isinstance(quote["categories"], list) and len(quote["categories"]) >= 1
        for category in quote["categories"]:
            assert category in EXPECTED_CATEGORIES, f"Unexpected category: {category!r}"


def test_no_duplicate_quote_texts() -> None:
    quotes = _load_quotes()
    normalized = [q["text"].strip().casefold() for q in quotes]
    assert len(set(normalized)) == len(normalized)


def test_all_expected_categories_are_represented() -> None:
    quotes = _load_quotes()
    present = {cat for q in quotes for cat in q["categories"]}
    assert present == EXPECTED_CATEGORIES
