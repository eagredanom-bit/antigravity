(() => {
  "use strict";

  const THEME_STORAGE_KEY = "famous-quotes-theme";
  const copyResetTimers = new WeakMap();

  const state = {
    author: "",
    selectedCategories: new Set(),
    currentQuote: null,
    matchingCount: 0,
    totalInCollection: 100,
    categoriesMeta: [],
    quotes: [],
    filterAbortController: null,
    randomAbortController: null,
    debounceTimer: null,
  };

  const els = {
    collectionBadge: document.getElementById("collection-badge"),
    themeToggle: document.getElementById("theme-toggle"),
    themeToggleLabel: document.getElementById("theme-toggle-label"),
    heroSection: document.getElementById("hero-section"),
    poolStatus: document.getElementById("pool-status"),
    heroId: document.getElementById("hero-id"),
    heroContent: document.getElementById("hero-content"),
    heroQuote: document.getElementById("hero-quote"),
    heroAuthor: document.getElementById("hero-author"),
    heroCategories: document.getElementById("hero-categories"),
    heroEmpty: document.getElementById("hero-empty"),
    heroResetBtn: document.getElementById("hero-reset-btn"),
    heroError: document.getElementById("hero-error"),
    randomBtn: document.getElementById("random-btn"),
    copyBtn: document.getElementById("copy-btn"),
    authorInput: document.getElementById("author-input"),
    authorClearBtn: document.getElementById("author-clear-btn"),
    authorSuggestions: document.getElementById("author-suggestions"),
    categoryChips: document.getElementById("category-chips"),
    activeFiltersBar: document.getElementById("active-filters-bar"),
    activeFiltersText: document.getElementById("active-filters-text"),
    clearFiltersBtn: document.getElementById("clear-filters-btn"),
    resultsCount: document.getElementById("results-count"),
    exportCsvBtn: document.getElementById("export-csv-btn"),
    resultsList: document.getElementById("results-list"),
    resultsEmpty: document.getElementById("results-empty"),
  };

  function applyTheme(theme, { persist = false } = {}) {
    const normalized = theme === "dark" ? "dark" : "light";
    const isDark = normalized === "dark";
    document.documentElement.dataset.theme = normalized;
    if (els.themeToggle) {
      els.themeToggle.setAttribute("aria-checked", String(isDark));
      els.themeToggle.setAttribute(
        "aria-label",
        isDark ? "Switch to light mode" : "Switch to dark mode"
      );
    }
    if (els.themeToggleLabel) {
      els.themeToggleLabel.textContent = isDark ? "Dark" : "Light";
    }
    if (persist) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, normalized);
      } catch {
        // Ignore storage restrictions (e.g. private browsing).
      }
    }
  }

  function initTheme() {
    const initial = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    applyTheme(initial);
  }

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    applyTheme(next, { persist: true });
  }

  function buildFilterParams(options = {}) {
    const params = new URLSearchParams();
    const author = state.author.trim();
    if (author) {
      params.set("author", author);
    }
    for (const category of state.selectedCategories) {
      params.append("category", category);
    }
    if (options.excludeId != null) {
      params.set("exclude_id", String(options.excludeId));
    }
    return params;
  }

  function hasActiveFilters() {
    return Boolean(state.author.trim()) || state.selectedCategories.size > 0;
  }

  function showError(message) {
    els.heroError.textContent = message;
    els.heroError.hidden = false;
  }

  function clearError() {
    els.heroError.textContent = "";
    els.heroError.hidden = true;
  }

  function renderAuthorSuggestions(authors) {
    els.authorSuggestions.replaceChildren();
    const fragment = document.createDocumentFragment();
    for (const entry of authors) {
      const option = document.createElement("option");
      option.value = entry.name;
      fragment.appendChild(option);
    }
    els.authorSuggestions.appendChild(fragment);
  }

  function renderCategoryChips() {
    els.categoryChips.replaceChildren();
    const fragment = document.createDocumentFragment();

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    const isAllActive = state.selectedCategories.size === 0;
    allBtn.className = isAllActive ? "chip is-active" : "chip";
    allBtn.setAttribute("aria-pressed", String(isAllActive));
    allBtn.dataset.category = "";
    allBtn.textContent = "All";

    const allCount = document.createElement("span");
    allCount.className = "chip-count";
    allCount.textContent = String(state.totalInCollection);
    allBtn.appendChild(allCount);
    fragment.appendChild(allBtn);

    for (const category of state.categoriesMeta) {
      const btn = document.createElement("button");
      btn.type = "button";
      const isSelected = state.selectedCategories.has(category.name);
      btn.className = isSelected ? "chip is-active" : "chip";
      btn.setAttribute("aria-pressed", String(isSelected));
      btn.dataset.category = category.name;
      btn.textContent = category.name;

      const countSpan = document.createElement("span");
      countSpan.className = "chip-count";
      countSpan.textContent = String(category.count);
      btn.appendChild(countSpan);

      fragment.appendChild(btn);
    }

    els.categoryChips.appendChild(fragment);
  }

  function renderActiveFiltersBar() {
    const active = hasActiveFilters();
    els.authorClearBtn.hidden = !state.author;
    els.activeFiltersBar.hidden = !active;

    if (!active) {
      els.activeFiltersText.textContent = "";
      return;
    }

    const parts = [];
    if (state.author.trim()) {
      parts.push(`Author contains "${state.author.trim()}"`);
    }
    if (state.selectedCategories.size > 0) {
      const cats = Array.from(state.selectedCategories).join(", ");
      const label = state.selectedCategories.size === 1 ? "Category" : "Categories (any)";
      parts.push(`${label}: ${cats}`);
    }
    els.activeFiltersText.textContent = `Active filters — ${parts.join(" • ")}`;
  }

  function renderHeroQuote() {
    const quote = state.currentQuote;

    if (!quote) {
      els.heroContent.hidden = true;
      els.heroEmpty.hidden = false;
      els.heroId.hidden = true;
      els.poolStatus.textContent = "0 matching quotes";
      els.randomBtn.disabled = true;
      els.copyBtn.disabled = true;
      return;
    }

    els.heroContent.hidden = false;
    els.heroEmpty.hidden = true;
    els.heroId.hidden = false;
    els.heroId.textContent = `#${quote.id}`;
    els.heroQuote.textContent = `“${quote.text}”`;
    els.heroAuthor.textContent = quote.author;
    els.heroAuthor.dataset.author = quote.author;

    els.heroCategories.replaceChildren();
    for (const category of quote.categories) {
      const tagBtn = document.createElement("button");
      tagBtn.type = "button";
      tagBtn.className = "tag-btn";
      tagBtn.textContent = category;
      tagBtn.dataset.category = category;
      tagBtn.title = `Filter by ${category}`;
      els.heroCategories.appendChild(tagBtn);
    }

    if (hasActiveFilters()) {
      const noun = state.matchingCount === 1 ? "matching quote" : "matching quotes";
      els.poolStatus.textContent = `Random pick from ${state.matchingCount} ${noun}`;
    } else {
      els.poolStatus.textContent = `Random pick from ${state.totalInCollection} quotes`;
    }

    els.randomBtn.disabled = state.matchingCount === 0;
    els.copyBtn.disabled = false;
  }

  function renderResultsList() {
    const total = state.quotes.length;
    const noun = total === 1 ? "quote" : "quotes";
    els.resultsCount.textContent = `Showing ${total} of ${state.totalInCollection} ${noun}`;
    if (els.exportCsvBtn) {
      els.exportCsvBtn.disabled = total === 0;
    }

    els.resultsList.replaceChildren();
    if (total === 0) {
      els.resultsEmpty.hidden = false;
      return;
    }

    els.resultsEmpty.hidden = true;
    const fragment = document.createDocumentFragment();
    const featuredId = state.currentQuote ? state.currentQuote.id : null;

    for (const quote of state.quotes) {
      const card = document.createElement("article");
      card.className = quote.id === featuredId ? "quote-card is-featured" : "quote-card";
      card.tabIndex = 0;
      card.dataset.quoteId = String(quote.id);
      card.setAttribute("aria-label", `Feature quote by ${quote.author}`);

      const textEl = document.createElement("p");
      textEl.className = "quote-card-text";
      textEl.textContent = `“${quote.text}”`;
      card.appendChild(textEl);

      const footer = document.createElement("div");
      footer.className = "quote-card-footer";

      const authorRow = document.createElement("div");
      authorRow.className = "quote-card-author-row";

      const authorBtn = document.createElement("button");
      authorBtn.type = "button";
      authorBtn.className = "author-link quote-card-author";
      authorBtn.textContent = quote.author;
      authorBtn.dataset.author = quote.author;
      authorBtn.title = `Filter quotes by ${quote.author}`;

      const idSpan = document.createElement("span");
      idSpan.className = "quote-card-id";
      idSpan.textContent = `#${quote.id}`;

      authorRow.appendChild(authorBtn);
      authorRow.appendChild(idSpan);
      footer.appendChild(authorRow);

      const bottomRow = document.createElement("div");
      bottomRow.className = "quote-card-bottom";

      const tagsEl = document.createElement("div");
      tagsEl.className = "tag-list";
      for (const category of quote.categories) {
        const tagBtn = document.createElement("button");
        tagBtn.type = "button";
        tagBtn.className = "tag-btn";
        tagBtn.textContent = category;
        tagBtn.dataset.category = category;
        tagBtn.title = `Filter by ${category}`;
        tagsEl.appendChild(tagBtn);
      }

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "card-copy-btn";
      copyBtn.textContent = "Copy";
      copyBtn.dataset.copyQuoteId = String(quote.id);
      copyBtn.title = "Copy quote to clipboard";
      copyBtn.setAttribute("aria-label", `Copy quote by ${quote.author} to clipboard`);

      bottomRow.appendChild(tagsEl);
      bottomRow.appendChild(copyBtn);
      footer.appendChild(bottomRow);

      card.appendChild(footer);
      fragment.appendChild(card);
    }

    els.resultsList.appendChild(fragment);
  }

  function updateFeaturedCardHighlight() {
    const featuredId = state.currentQuote ? String(state.currentQuote.id) : null;
    for (const card of els.resultsList.children) {
      card.classList.toggle("is-featured", card.dataset.quoteId === featuredId);
    }
  }

  async function fetchRandomQuote({ excludeCurrent = false } = {}) {
    if (state.randomAbortController) {
      state.randomAbortController.abort();
    }
    const controller = new AbortController();
    state.randomAbortController = controller;

    const excludeId =
      excludeCurrent && state.currentQuote ? state.currentQuote.id : null;
    const params = buildFilterParams({ excludeId });
    const query = params.toString();
    const url = query ? `/api/quotes/random?${query}` : "/api/quotes/random";

    els.randomBtn.disabled = true;
    els.randomBtn.setAttribute("aria-busy", "true");
    clearError();

    try {
      const response = await fetch(url, { signal: controller.signal });
      if (response.status === 404) {
        state.currentQuote = null;
        state.matchingCount = 0;
        renderHeroQuote();
        updateFeaturedCardHighlight();
        return;
      }
      if (!response.ok) {
        throw new Error(`Request failed (${response.status})`);
      }
      const data = await response.json();
      state.currentQuote = data.quote;
      state.matchingCount = data.matching_count;
      renderHeroQuote();
      updateFeaturedCardHighlight();
    } catch (err) {
      if (err.name === "AbortError") {
        return;
      }
      showError("Could not load a random quote. Please try again.");
    } finally {
      if (state.randomAbortController === controller) {
        els.randomBtn.removeAttribute("aria-busy");
        els.randomBtn.disabled = state.matchingCount === 0;
      }
    }
  }

  async function refreshFilteredQuotes() {
    if (state.filterAbortController) {
      state.filterAbortController.abort();
    }
    const controller = new AbortController();
    state.filterAbortController = controller;

    const params = buildFilterParams();
    const query = params.toString();
    const listUrl = query ? `/api/quotes?${query}` : "/api/quotes";
    const randomUrl = query ? `/api/quotes/random?${query}` : "/api/quotes/random";

    clearError();
    renderCategoryChips();
    renderActiveFiltersBar();

    try {
      const [listRes, randomRes] = await Promise.all([
        fetch(listUrl, { signal: controller.signal }),
        fetch(randomUrl, { signal: controller.signal }),
      ]);

      if (!listRes.ok) {
        throw new Error(`Failed to fetch quotes (${listRes.status})`);
      }
      const listData = await listRes.json();
      state.quotes = listData.quotes;
      state.totalInCollection = listData.total_in_collection;
      state.matchingCount = listData.total;

      if (randomRes.status === 404) {
        state.currentQuote = null;
      } else if (!randomRes.ok) {
        throw new Error(`Failed to fetch random quote (${randomRes.status})`);
      } else {
        const randomData = await randomRes.json();
        state.currentQuote = randomData.quote;
        state.matchingCount = randomData.matching_count;
      }

      renderHeroQuote();
      renderResultsList();
    } catch (err) {
      if (err.name === "AbortError") {
        return;
      }
      showError("Unable to load quotes right now. Please check the server and try again.");
    }
  }

  function applyAuthorFilter(authorName) {
    clearTimeout(state.debounceTimer);
    state.author = authorName;
    els.authorInput.value = authorName;
    refreshFilteredQuotes();
  }

  function selectSingleCategory(categoryName) {
    state.selectedCategories.clear();
    if (categoryName) {
      state.selectedCategories.add(categoryName);
    }
    refreshFilteredQuotes();
  }

  function resetAllFilters() {
    clearTimeout(state.debounceTimer);
    state.author = "";
    state.selectedCategories.clear();
    els.authorInput.value = "";
    refreshFilteredQuotes();
  }

  async function copyQuoteToClipboard(quote, buttonEl, defaultLabel) {
    if (!quote) {
      return;
    }
    const formatted = `"${quote.text}" — ${quote.author}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(formatted);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = formatted;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }

      if (buttonEl) {
        const prevTimer = copyResetTimers.get(buttonEl);
        if (prevTimer) {
          clearTimeout(prevTimer);
        }
        buttonEl.textContent = "Copied!";
        buttonEl.classList.add("is-copied");
        const nextTimer = setTimeout(() => {
          buttonEl.textContent = defaultLabel;
          buttonEl.classList.remove("is-copied");
          copyResetTimers.delete(buttonEl);
        }, 1800);
        copyResetTimers.set(buttonEl, nextTimer);
      }
    } catch {
      showError("Could not copy quote to clipboard.");
    }
  }

  function exportMatchingQuotesToCsv() {
    if (state.quotes.length === 0) {
      return;
    }
    const params = buildFilterParams();
    const query = params.toString();
    const url = query ? `/api/quotes/export.csv?${query}` : "/api/quotes/export.csv";

    const link = document.createElement("a");
    link.href = url;
    link.download = hasActiveFilters()
      ? "famous-quotes-filtered.csv"
      : "famous-quotes.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function featureQuoteById(quoteId) {
    const found = state.quotes.find((item) => item.id === quoteId);
    if (!found) {
      return;
    }
    state.currentQuote = found;
    renderHeroQuote();
    updateFeaturedCardHighlight();
    els.heroSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function bindEvents() {
    if (els.themeToggle) {
      els.themeToggle.addEventListener("click", toggleTheme);
    }

    if (els.exportCsvBtn) {
      els.exportCsvBtn.addEventListener("click", exportMatchingQuotesToCsv);
    }

    els.randomBtn.addEventListener("click", () => {
      fetchRandomQuote({ excludeCurrent: true });
    });

    els.copyBtn.addEventListener("click", () => {
      copyQuoteToClipboard(state.currentQuote, els.copyBtn, "Copy to Clipboard");
    });
    els.heroResetBtn.addEventListener("click", resetAllFilters);
    els.clearFiltersBtn.addEventListener("click", resetAllFilters);

    els.authorInput.addEventListener("input", (event) => {
      state.author = event.target.value;
      els.authorClearBtn.hidden = !state.author;
      clearTimeout(state.debounceTimer);
      state.debounceTimer = setTimeout(() => {
        refreshFilteredQuotes();
      }, 200);
    });

    els.authorClearBtn.addEventListener("click", () => {
      applyAuthorFilter("");
      els.authorInput.focus();
    });

    els.categoryChips.addEventListener("click", (event) => {
      const chip = event.target.closest("button[data-category]");
      if (!chip) {
        return;
      }
      const category = chip.dataset.category;
      if (!category) {
        state.selectedCategories.clear();
      } else if (state.selectedCategories.has(category)) {
        state.selectedCategories.delete(category);
      } else {
        state.selectedCategories.add(category);
      }
      refreshFilteredQuotes();
    });

    els.heroAuthor.addEventListener("click", () => {
      const author = els.heroAuthor.dataset.author;
      if (author) {
        applyAuthorFilter(author);
      }
    });

    els.heroCategories.addEventListener("click", (event) => {
      const tagBtn = event.target.closest("button[data-category]");
      if (tagBtn && tagBtn.dataset.category) {
        selectSingleCategory(tagBtn.dataset.category);
      }
    });

    els.resultsList.addEventListener("click", (event) => {
      const copyBtn = event.target.closest("button[data-copy-quote-id]");
      if (copyBtn) {
        event.stopPropagation();
        const quote = state.quotes.find(
          (item) => item.id === Number(copyBtn.dataset.copyQuoteId)
        );
        copyQuoteToClipboard(quote, copyBtn, "Copy");
        return;
      }

      const authorBtn = event.target.closest("button[data-author]");
      if (authorBtn) {
        event.stopPropagation();
        applyAuthorFilter(authorBtn.dataset.author);
        return;
      }

      const tagBtn = event.target.closest("button[data-category]");
      if (tagBtn) {
        event.stopPropagation();
        selectSingleCategory(tagBtn.dataset.category);
        return;
      }

      const card = event.target.closest(".quote-card[data-quote-id]");
      if (card) {
        featureQuoteById(Number(card.dataset.quoteId));
      }
    });

    els.resultsList.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") {
        return;
      }
      if (event.target.matches("button")) {
        return;
      }
      const card = event.target.closest(".quote-card[data-quote-id]");
      if (card) {
        event.preventDefault();
        featureQuoteById(Number(card.dataset.quoteId));
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const tag = document.activeElement ? document.activeElement.tagName : "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return;
      }
      if (event.key === "r" || event.key === "R") {
        if (!els.randomBtn.disabled) {
          event.preventDefault();
          fetchRandomQuote({ excludeCurrent: true });
        }
      }
    });
  }

  async function init() {
    initTheme();
    bindEvents();

    try {
      const metaRes = await fetch("/api/meta");
      if (!metaRes.ok) {
        throw new Error(`Failed to load metadata (${metaRes.status})`);
      }
      const meta = await metaRes.json();
      state.totalInCollection = meta.total_quotes;
      state.categoriesMeta = meta.categories;
      els.collectionBadge.textContent = `${meta.total_quotes} Curated Quotes`;
      renderAuthorSuggestions(meta.authors);
      renderCategoryChips();
    } catch {
      showError("Could not load quote metadata. Please reload the page.");
    }

    await refreshFilteredQuotes();
  }

  init();
})();
