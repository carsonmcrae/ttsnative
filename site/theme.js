// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/* Purpose: Apply the visitor’s site theme before paint and keep the header toggle in sync. */
(() => {
  const key = 'ttsnative-site-theme';
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  let choice;
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'dark' || saved === 'light') choice = saved;
  } catch {
    // The choice still works on the current page if storage is unavailable.
  }
  const isDark = () => (choice ? choice === 'dark' : system.matches);
  const apply = () => {
    if (choice) root.dataset.theme = choice;
    const button = document.getElementById('theme-toggle');
    if (button) {
      button.textContent = isDark() ? '☀ Light mode' : '☾ Dark mode';
      button.hidden = false;
    }
  };
  apply();
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('theme-toggle');
    if (!button) return;
    apply();
    system.addEventListener('change', apply);
    button.addEventListener('click', () => {
      choice = isDark() ? 'light' : 'dark';
      try {
        localStorage.setItem(key, choice);
      } catch {
        // Continue using the selected theme on this page.
      }
      apply();
    });
  });
})();
