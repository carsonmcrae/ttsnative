/*
 * Purpose: Apply the saved appearance before first paint (no flash of the wrong theme or design).
 * Scope: Mirrors the validated choices in src/lib/theme.ts and src/lib/backgroundDesign.ts.
 *   Kept as a static blocking file because the CSP forbids inline scripts.
 * Does NOT belong: Changing preferences during an app session.
 */
(function () {
  var root = document.documentElement;
  var bases = [
    'light',
    'dark',
    'paper',
    'sepia',
    'night',
    'contrast-light',
    'contrast-dark',
    'blush-pink',
    'sage-green',
    'sky-blue',
    'lavender',
    'forest-green',
    'ocean-blue',
    'peach-sunset',
  ];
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
  root.classList.toggle(
    'dark',
    ['dark', 'night', 'contrast-dark', 'forest-green', 'ocean-blue'].indexOf(base) >= 0,
  );
  var askedForMore = window.matchMedia && window.matchMedia('(prefers-contrast: more)').matches;
  root.classList.toggle('contrast-more', contrast === 'more' || !!askedForMore);

  var background = null;
  try {
    background = JSON.parse(window.localStorage.getItem('ltts.backgroundDesign'));
  } catch (e) {
    // An unavailable or invalid preference leaves the canvas solid.
  }
  var patterns = ['grid', 'dots', 'graph', 'ruled', 'linen', 'geometric'];
  if (background && patterns.indexOf(background.design) >= 0) {
    root.dataset.backgroundDesign = background.design;
    root.dataset.backgroundIntensity = background.intensity === 'standard' ? 'standard' : 'subtle';
    root.dataset.backgroundSpacing =
      ['close', 'wide'].indexOf(background.spacing) >= 0 ? background.spacing : 'standard';
  }
})();
