"""Unit and integration tests for the Famous Quotes Flask application."""

from __future__ import annotations

import csv
import io

import pytest

from app import create_app


@pytest.fixture()
def client():
    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as test_client:
        yield test_client


def test_index_renders_html(client) -> None:
    res = client.get("/")
    assert res.status_code == 200
    html = res.get_data(as_text=True)
    assert "Famous Quotes" in html
    assert "100 Curated Quotes" in html
    assert "/static/css/styles.css" in html
    assert "/static/js/app.js" in html


def test_static_assets_are_served(client) -> None:
    css_res = client.get("/static/css/styles.css")
    js_res = client.get("/static/js/app.js")
    assert css_res.status_code == 200
    assert js_res.status_code == 200


def test_meta_endpoint(client) -> None:
    res = client.get("/api/meta")
    assert res.status_code == 200
    data = res.get_json()
    assert data["total_quotes"] == 100
    assert len(data["categories"]) == 8
    category_names = [item["name"] for item in data["categories"]]
    assert category_names == sorted(category_names, key=str.casefold)
    assert all(item["count"] > 0 for item in data["categories"])

    author_names = [item["name"] for item in data["authors"]]
    assert author_names == sorted(author_names, key=str.casefold)
    assert sum(item["count"] for item in data["authors"]) == 100


def test_quotes_unfiltered_returns_all_100(client) -> None:
    res = client.get("/api/quotes")
    assert res.status_code == 200
    data = res.get_json()
    assert data["total"] == 100
    assert data["total_in_collection"] == 100
    assert len(data["quotes"]) == 100


def test_quotes_filter_by_author_partial_case_insensitive(client) -> None:
    res = client.get("/api/quotes", query_string={"author": "  einstein "})
    assert res.status_code == 200
    data = res.get_json()
    assert data["total"] == 3
    assert all(q["author"] == "Albert Einstein" for q in data["quotes"])


def test_quotes_filter_by_single_category_case_insensitive(client) -> None:
    res = client.get("/api/quotes", query_string={"category": "humor & wit"})
    assert res.status_code == 200
    data = res.get_json()
    assert data["total"] > 0
    assert all("Humor & Wit" in q["categories"] for q in data["quotes"])


def test_quotes_filter_by_multiple_categories_uses_union(client) -> None:
    single_a = client.get("/api/quotes", query_string={"category": "Humor & Wit"}).get_json()["quotes"]
    single_b = client.get("/api/quotes", query_string={"category": "Science & Technology"}).get_json()["quotes"]
    expected_ids = {q["id"] for q in single_a} | {q["id"] for q in single_b}

    multi_repeatable = client.get(
        "/api/quotes?category=Humor+%26+Wit&category=Science+%26+Technology"
    ).get_json()
    assert {q["id"] for q in multi_repeatable["quotes"]} == expected_ids
    assert multi_repeatable["total"] == len(expected_ids)

    multi_csv = client.get(
        "/api/quotes",
        query_string={"category": "Humor & Wit,Science & Technology"},
    ).get_json()
    assert {q["id"] for q in multi_csv["quotes"]} == expected_ids


def test_quotes_combined_author_and_category_uses_and(client) -> None:
    res = client.get(
        "/api/quotes",
        query_string={"author": "einstein", "category": "Creativity & Art"},
    )
    assert res.status_code == 200
    data = res.get_json()
    assert data["total"] == 1
    assert data["quotes"][0]["author"] == "Albert Einstein"
    assert "Creativity & Art" in data["quotes"][0]["categories"]


def test_quotes_no_matches_returns_empty_list(client) -> None:
    res = client.get("/api/quotes", query_string={"author": "No Such Author XYZ"})
    assert res.status_code == 200
    data = res.get_json()
    assert data["quotes"] == []
    assert data["total"] == 0
    assert data["total_in_collection"] == 100


def test_random_quote_unfiltered(client) -> None:
    res = client.get("/api/quotes/random")
    assert res.status_code == 200
    data = res.get_json()
    assert data["matching_count"] == 100
    assert 1 <= data["quote"]["id"] <= 100
    assert data["quote"]["text"]
    assert data["quote"]["author"]
    assert data["quote"]["categories"]


def test_random_quote_respects_filters(client) -> None:
    res = client.get(
        "/api/quotes/random",
        query_string={"author": "twain", "category": "Humor & Wit"},
    )
    assert res.status_code == 200
    data = res.get_json()
    assert data["matching_count"] == 3
    assert data["quote"]["author"] == "Mark Twain"
    assert "Humor & Wit" in data["quote"]["categories"]


def test_random_quote_excludes_current_id_when_multiple_match(client) -> None:
    einstein_quotes = client.get("/api/quotes", query_string={"author": "Albert Einstein"}).get_json()["quotes"]
    excluded_id = einstein_quotes[0]["id"]

    for _ in range(25):
        res = client.get(
            "/api/quotes/random",
            query_string={"author": "Albert Einstein", "exclude_id": str(excluded_id)},
        )
        assert res.status_code == 200
        data = res.get_json()
        assert data["matching_count"] == 3
        assert data["quote"]["id"] != excluded_id


def test_random_quote_returns_sole_match_even_with_exclude_id(client) -> None:
    turing = client.get("/api/quotes", query_string={"author": "Alan Turing"}).get_json()["quotes"]
    assert len(turing) == 1
    sole_id = turing[0]["id"]

    res = client.get(
        "/api/quotes/random",
        query_string={"author": "Alan Turing", "exclude_id": str(sole_id)},
    )
    assert res.status_code == 200
    data = res.get_json()
    assert data["matching_count"] == 1
    assert data["quote"]["id"] == sole_id


def test_random_quote_handles_invalid_exclude_id_gracefully(client) -> None:
    res = client.get("/api/quotes/random", query_string={"exclude_id": "invalid"})
    assert res.status_code == 200
    assert res.get_json()["matching_count"] == 100


def test_random_quote_returns_404_when_no_matches(client) -> None:
    res = client.get("/api/quotes/random", query_string={"author": "Nonexistent Person"})
    assert res.status_code == 404
    data = res.get_json()
    assert data["matching_count"] == 0
    assert "error" in data


def test_ui_includes_theme_toggle_export_and_copy_controls(client) -> None:
    html = client.get("/").get_data(as_text=True)
    assert 'id="theme-toggle"' in html
    assert 'role="switch"' in html
    assert 'id="export-csv-btn"' in html
    assert "Export to CSV" in html
    assert "Copy to Clipboard" in html

    css = client.get("/static/css/styles.css").get_data(as_text=True)
    assert ':root[data-theme="dark"]' in css

    js = client.get("/static/js/app.js").get_data(as_text=True)
    assert "data-copy-quote-id" in js or "copyQuoteId" in js


def test_export_csv_unfiltered(client) -> None:
    res = client.get("/api/quotes/export.csv")
    assert res.status_code == 200
    assert res.mimetype == "text/csv"
    assert 'filename="famous-quotes.csv"' in res.headers["Content-Disposition"]

    rows = list(csv.reader(io.StringIO(res.get_data(as_text=True))))
    assert rows[0] == ["id", "text", "author", "categories"]
    assert len(rows) == 101
    assert rows[1][0] == "1"
    assert rows[1][2] == "Albert Einstein"


def test_export_csv_filtered(client) -> None:
    res = client.get(
        "/api/quotes/export.csv",
        query_string={"author": "einstein", "category": "Creativity & Art"},
    )
    assert res.status_code == 200
    assert 'filename="famous-quotes-filtered.csv"' in res.headers["Content-Disposition"]

    rows = list(csv.reader(io.StringIO(res.get_data(as_text=True))))
    assert rows[0] == ["id", "text", "author", "categories"]
    assert len(rows) == 2
    assert rows[1][2] == "Albert Einstein"
    assert "Creativity & Art" in rows[1][3]


def test_export_csv_empty_filter_returns_header_only(client) -> None:
    res = client.get("/api/quotes/export.csv", query_string={"author": "NoSuchAuthorXYZ"})
    assert res.status_code == 200
    rows = list(csv.reader(io.StringIO(res.get_data(as_text=True))))
    assert rows == [["id", "text", "author", "categories"]]
