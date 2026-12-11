// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Store the decorative background for this device and apply it to the app.
 * Scope: Validated canvas design, intensity and spacing shared with the first-paint script.
 * Does NOT belong: Theme palettes or document appearance.
 */
import { useEffect } from 'react';
import {
  readAppearanceOptions,
  saveAppearanceSetting,
  useAppearanceSetting,
} from './appearanceSetting';

export const BACKGROUND_DESIGN_OPTIONS = {
  design: {
    solid: 'Solid',
    grid: 'Minimal grid',
    dots: 'Dotted grid',
    graph: 'Graph paper',
    ruled: 'Ruled notebook',
    linen: 'Linen',
    geometric: 'Geometric',
  },
  intensity: { subtle: 'Subtle', standard: 'Standard' },
  spacing: { close: 'Close', standard: 'Standard', wide: 'Wide' },
} as const;

export type BackgroundDesign = {
  [K in keyof typeof BACKGROUND_DESIGN_OPTIONS]: keyof (typeof BACKGROUND_DESIGN_OPTIONS)[K];
};

export const DEFAULT_BACKGROUND_DESIGN: BackgroundDesign = {
  design: 'solid',
  intensity: 'subtle',
  spacing: 'standard',
};
export const BACKGROUND_DESIGN_KEY = 'ltts.backgroundDesign';

function decode(value: unknown): BackgroundDesign {
  return readAppearanceOptions(value, DEFAULT_BACKGROUND_DESIGN, BACKGROUND_DESIGN_OPTIONS);
}

function apply({ design, intensity, spacing }: BackgroundDesign): void {
  const { dataset } = document.documentElement;
  if (design === 'solid') {
    delete dataset.backgroundDesign;
    delete dataset.backgroundIntensity;
    delete dataset.backgroundSpacing;
    return;
  }
  dataset.backgroundDesign = design;
  dataset.backgroundIntensity = intensity;
  dataset.backgroundSpacing = spacing;
}

function save(background: BackgroundDesign): void {
  saveAppearanceSetting(BACKGROUND_DESIGN_KEY, background);
}

export function useBackgroundDesign(): [BackgroundDesign, (background: BackgroundDesign) => void] {
  const background = useAppearanceSetting(BACKGROUND_DESIGN_KEY, decode);
  useEffect(() => apply(background), [background]);
  return [background, save];
}
