# Famous Quotes

A lightweight web application built with **Python Flask**, **HTML5**, **CSS3**, and **plain vanilla JavaScript** (no frameworks or external CDNs) to display random quotes from a curated collection of 100 well-known quotes, with live author search and multi-category filtering.

## Features

- **100 Curated Well-Known Quotes** organized across 8 categories (`Science & Technology`, `Philosophy & Wisdom`, `Creativity & Art`, `Leadership & Action`, `Perseverance & Courage`, `Literature & Language`, `Humor & Wit`, and `Life & Happiness`).
- **Featured Random Quote Hero Card**: Displays a random quote on load and fetches a fresh random quote on demand (respecting active author and category filters and avoiding immediate repeats when multiple quotes match).
- **Author Search**: Live debounced case-insensitive search with native autocomplete suggestions.
- **Category Filters**: Toggle one or more category chips (union `OR` across selected categories; `AND` with the author search).
- **Interactive Quote Cards**: Click any quote card to feature it in the hero view, click an author or category badge to filter by it, copy any quote directly to your clipboard, export matching quotes to CSV, or press `R` for a new random quote.
- **Dark / Light Mode Switch**: Header toggle switch swaps CSS `:root` variables between light and dark color schemes and saves your preference in `localStorage`.

## Setup

```bash
cd famous-quotes
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

## Running the App

```bash
.venv/bin/python app.py
```

Open [http://127.0.0.1:5000](http://127.0.0.1:5000) in your browser. Set the `PORT` environment variable to use a different port (e.g. `PORT=5050 .venv/bin/python app.py`).

## API Endpoints

- `GET /` — Serves the main web interface.
- `GET /api/meta` — Returns total quote count, sorted categories with counts, and sorted authors with counts.
- `GET /api/quotes` — Lists quotes with optional `author` (partial, case-insensitive) and `category` (repeatable or comma-separated) query parameters.
- `GET /api/quotes/random` — Returns a random quote matching optional `author` and `category` filters, plus optional `exclude_id` to avoid repeating the currently displayed quote.
- `GET /api/quotes/export.csv` — Exports all quotes (or the currently filtered subset via `author` and `category` query parameters) as a downloadable CSV file.

## Running Tests

```bash
.venv/bin/pytest -v
```
