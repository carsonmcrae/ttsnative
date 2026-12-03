/*
 * Purpose: Apply the saved theme and contrast before first paint (no flash of the wrong theme).
 * Scope: Mirrors the validated choices in src/lib/theme.ts and sets attributes on <html>; it
 *   runs before CSS paints. Kept as a static file because the CSP forbids inline scripts.
 * Does NOT belong: Theme switching UI (src/lib/theme.ts).
 */
(function () {
  var root = document.documentElement;
  var bases = ['light', 'dark', 'paper', 'sepia', 'night', 'contrast-light', 'contrast-dark'];
  var accents = ['default', 'indigo', 'teal', 'berry'];
  var stored = null;
  var contrast = null;
  var custom = null;
  try {
    stored = window.localStorage.getItem('ltts.theme');
    contrast = window.localStorage.getItem('ltts.contrast');
    if (stored === 'custom') custom = JSON.parse(window.localStorage.getItem('ltts.theme.custom'));
  } catch (e) {
    // Missing, unavailable, or invalid preferences use the defaults below.
  }
  var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  var systemTheme = prefersDark ? 'dark' : 'light';
  var theme = bases.indexOf(stored) >= 0 || stored === 'custom' ? stored : systemTheme;
  var base = theme;
  if (theme === 'custom') {
    base = custom && bases.indexOf(custom.base) >= 0 ? custom.base : 'paper';
    root.dataset.themeBase = base;
    root.dataset.themeAccent =
      custom && accents.indexOf(custom.accent) >= 0 ? custom.accent : 'default';
  }
  root.dataset.theme = theme;
  root.classList.toggle('dark', ['dark', 'night', 'contrast-dark'].indexOf(base) >= 0);
  var askedForMore = window.matchMedia && window.matchMedia('(prefers-contrast: more)').matches;
  root.classList.toggle('contrast-more', contrast === 'more' || !!askedForMore);
})();
