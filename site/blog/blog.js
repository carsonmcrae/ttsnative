// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/*
 * Purpose: Add filtering, date order and pagination to the blog index.
 * Scope: Enhance the static article cards already delivered in the page.
 * Does NOT belong: Article content, publication rules or crawling metadata.
 */
(() => {
  const byId = (id) => document.getElementById(id);
  const list = byId('post-list');
  const search = byId('post-search');
  const sort = byId('post-sort');
  const previous = byId('post-previous');
  const next = byId('post-next');
  const results = byId('post-results');
  const pageSize = 10;
  let page = 1;
  const posts = [...list.querySelectorAll('.post-card')].map((card) => ({
    card,
    date: Date.parse(card.querySelector('time').dateTime),
    text: [...card.querySelectorAll('.post-meta, h2, p')]
      .map((element) => element.textContent)
      .join(' ')
      .toLowerCase(),
  }));

  function render() {
    const terms = search.value.trim().toLowerCase().split(/\s+/);
    const direction = sort.value === 'oldest' ? 1 : -1;
    const matches = posts
      .filter(({ text }) => terms.every((term) => text.includes(term)))
      .sort((a, b) => direction * (a.date - b.date));
    const pages = Math.ceil(matches.length / pageSize);
    const start = (page - 1) * pageSize;
    list.replaceChildren(...matches.slice(start, start + pageSize).map(({ card }) => card));
    results.textContent = matches.length
      ? `Showing ${start + 1}–${Math.min(start + pageSize, matches.length)} of ${matches.length} articles.`
      : 'No articles match your search.';
    byId('post-pagination').hidden = pages <= 1;
    byId('post-page').textContent = `Page ${page} of ${pages}`;
    previous.disabled = page === 1;
    next.disabled = page >= pages;
  }

  function reset() {
    page = 1;
    render();
  }

  function turn(delta, button) {
    page += delta;
    render();
    if (button.disabled) (delta > 0 ? previous : next).focus();
  }

  search.addEventListener('input', reset);
  sort.addEventListener('change', reset);
  previous.addEventListener('click', () => turn(-1, previous));
  next.addEventListener('click', () => turn(1, next));
  render();
  search.disabled = sort.disabled = false;
})();
