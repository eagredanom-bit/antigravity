"""Flask application serving the Famous Quotes UI and JSON API."""

from __future__ import annotations

import csv
import io
import os
from pathlib import Path
from typing import Any

from flask import Flask, Response, jsonify, render_template, request

from quotes_service import QuoteService


def _parse_categories() -> list[str]:
    """Parse category query parameters (supports repeatable and comma-separated values)."""
    raw_values = request.args.getlist("category")
    categories: list[str] = []
    for raw in raw_values:
        for part in raw.split(","):
            cleaned = part.strip()
            if cleaned:
                categories.append(cleaned)
    return categories


def _parse_exclude_id() -> int | None:
    """Parse optional exclude_id query parameter as an integer."""
    raw = request.args.get("exclude_id", "").strip()
    if not raw:
        return None
    try:
        return int(raw)
    except ValueError:
        return None


def create_app(quotes_path: Path | None = None) -> Flask:
    """Create and configure the Flask application instance."""
    app = Flask(__name__)
    data_path = quotes_path or (Path(__file__).resolve().parent / "data" / "quotes.json")
    service = QuoteService.load_from_file(data_path)
    app.config["QUOTE_SERVICE"] = service

    @app.get("/")
    def index() -> str:
        return render_template("index.html", total_quotes=service.total_quotes)

    @app.get("/api/meta")
    def api_meta() -> Response:
        return jsonify(service.get_metadata())

    @app.get("/api/quotes")
    def api_quotes() -> Response:
        author = request.args.get("author", "").strip() or None
        categories = _parse_categories()
        quotes = service.filter_quotes(author=author, categories=categories)
        payload: dict[str, Any] = {
            "quotes": quotes,
            "total": len(quotes),
            "total_in_collection": service.total_quotes,
        }
        return jsonify(payload)

    @app.get("/api/quotes/random")
    def api_random_quote() -> tuple[Response, int] | Response:
        author = request.args.get("author", "").strip() or None
        categories = _parse_categories()
        exclude_id = _parse_exclude_id()
        quote, matching_count = service.random_quote(
            author=author,
            categories=categories,
            exclude_id=exclude_id,
        )
        if quote is None:
            return (
                jsonify(
                    {
                        "error": "No quotes found matching the given filters.",
                        "matching_count": 0,
                    }
                ),
                404,
            )
        return jsonify({"quote": quote, "matching_count": matching_count})

    @app.get("/api/quotes/export.csv")
    def api_export_csv() -> Response:
        author = request.args.get("author", "").strip() or None
        categories = _parse_categories()
        quotes = service.filter_quotes(author=author, categories=categories)

        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow(["id", "text", "author", "categories"])
        for quote in quotes:
            writer.writerow(
                [
                    quote["id"],
                    quote["text"],
                    quote["author"],
                    "; ".join(quote["categories"]),
                ]
            )

        filename = (
            "famous-quotes-filtered.csv"
            if (author or categories)
            else "famous-quotes.csv"
        )
        return Response(
            buffer.getvalue(),
            mimetype="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{filename}"',
            },
        )

    return app


app = create_app()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "0") == "1"
    app.run(host="127.0.0.1", port=port, debug=debug)
