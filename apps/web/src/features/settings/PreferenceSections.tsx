// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Settings sections for appearance and playback preferences.
 * Scope: Theme and the reading text's size, line spacing and typeface (per device, with a preview),
 *   default voice, playback speed, speaking pace, export format and
 *   read-along auto-scroll — saved to the server so every browser shares them.
 * Does NOT belong: Engines, storage or diagnostics (SystemSections).
 */
import { FailureBanner } from '@/components/ui/RecoverableError';
import { useState } from 'react';
import { describeError } from '@/api/client';
import { DESKTOP_ZOOM_LEVELS, useDesktopZoom } from '@/app/DesktopZoom';
import { usePreferences, useSavePreferences, useVoices } from '@/api/queries';
import type { Preferences } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Field, Select, Switch } from '@/components/ui/Field';
import { Section } from '@/components/ui/Layout';
import { Slider } from '@/components/ui/Slider';
import { SENTENCE_REPETITIONS } from '@/features/player/controller';
import { usePlayer } from '@/features/player/PlayerProvider';
import { SPEEDS } from '@/features/player/useShortcuts';
import { DEFAULT_BACKGROUND_DESIGN, useBackgroundDesign } from '@/lib/backgroundDesign';
import { DEFAULT_CONTRAST, useContrast } from '@/lib/contrast';
import { useReadingText } from '@/lib/readingText';
import { DEFAULT_CUSTOM_THEME, DEFAULT_THEME, useCustomTheme, useTheme } from '@/lib/theme';
import { useWritingAppearance } from '@/lib/writingAppearance';
import { BackgroundDesignControls } from './BackgroundDesignControls';
import { DocumentAppearanceControls } from './DocumentAppearanceControls';
import { InterfaceSoundSettings } from './InterfaceSoundSettings';
import { ContrastControls, ThemeControls } from './ThemeControls';

export function useAppearancePreferences() {
  const [theme, setTheme] = useTheme();
  const [custom, setCustom] = useCustomTheme();
  const [contrast, setContrast] = useContrast();
  const [background, setBackground] = useBackgroundDesign();
  const [text, setText, restoreText] = useReadingText();
  const writing = useWritingAppearance();
  const zoom = useDesktopZoom();
  const restoreChrome = () => {
    setTheme(DEFAULT_THEME);
    setCustom(DEFAULT_CUSTOM_THEME);
    setContrast(DEFAULT_CONTRAST);
    setBackground(DEFAULT_BACKGROUND_DESIGN);
    zoom?.reset();
  };
  const restore = () => {
    restoreChrome();
    restoreText();
    writing[2]();
  };
  return {
    theme,
    setTheme,
    custom,
    setCustom,
    contrast,
    setContrast,
    background,
    setBackground,
    text,
    setText,
    writing,
    zoom,
    restore,
    restoreChrome,
    restoreText,
  };
}

export function AppearanceSection({
  appearance,
}: Readonly<{ appearance: ReturnType<typeof useAppearancePreferences> }>) {
  const { background, setBackground, text, setText, restoreText, writing, zoom, restore } =
    appearance;
  const [confirming, setConfirming] = useState(false);
  return (
    <Section
      id="appearance"
      title="Appearance"
      description="Changes apply immediately on this device."
    >
      <div className="flex flex-col gap-5">
        <ThemeControls {...appearance} />
        <BackgroundDesignControls background={background} onChange={setBackground} />
        <ContrastControls {...appearance} />
        {zoom ? (
          <Field
            className="max-w-md"
            label="App zoom"
            hint="Use Ctrl and plus or minus to adjust. Ctrl+0 returns to 100%."
            error={zoom.failed ? 'Couldn’t change app zoom.' : undefined}
          >
            {({ id, describedBy }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                value={zoom.level}
                onChange={(event) => {
                  const next = DESKTOP_ZOOM_LEVELS.find(
                    (level) => String(level) === event.target.value,
                  );
                  if (next) zoom.setLevel(next);
                }}
              >
                {DESKTOP_ZOOM_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level}%
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}
        {zoom?.failed ? <ErrorReference /> : null}
        <DocumentAppearanceControls
          text={text}
          setText={setText}
          restoreText={restoreText}
          writing={writing}
        />
        <div className="border-t border-line pt-4">
          <Button onClick={() => setConfirming(true)}>Restore appearance defaults</Button>
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            title="Restore device appearance?"
            description="Restore the theme, background design, contrast, app zoom, reading appearance and Writing Desk appearance on this device."
            confirmLabel="Restore appearance"
            destructive={false}
            onConfirm={() => {
              restore();
              setConfirming(false);
            }}
          />
        </div>
      </div>
    </Section>
  );
}

export function PlaybackSection() {
  const preferences = usePreferences();
  return (
    <Section
      id="playback"
      title="Playback"
      description="Choose how narration plays and audio exports are saved."
    >
      {preferences.isError ? (
        <Banner
          tone="error"
          title="Couldn’t load playback preferences"
          action={
            <Button size="sm" onClick={() => void preferences.refetch()}>
              Retry
            </Button>
          }
        >
          {describeError(preferences.error)}
        </Banner>
      ) : null}
      {preferences.isPending ? <StatusRegion>Loading playback preferences…</StatusRegion> : null}
      {preferences.data ? <PlaybackOptions prefs={preferences.data} /> : null}
      <InterfaceSoundSettings />
    </Section>
  );
}

export function usePlaybackPreferences() {
  const save = useSavePreferences();
  const { controller } = usePlayer();
  const restore = async (
    onRestore?: () => void,
    scope: 'playback' | 'reading' | 'voice' | null = null,
  ) => {
    const defaults = await save.mutateAsync(scope).catch(() => undefined);
    if (!defaults) return; // the mutation exposes the error to the caller
    if (scope === 'playback' || scope === null) {
      controller.setRate(defaults.playbackRate);
      void controller.setPace(defaults.pace);
      controller.setSentenceRepetitions(1);
    }
    if ((scope === 'voice' || scope === null) && !controller.getState().document)
      void controller.setVoice(defaults.defaultVoiceId);
    onRestore?.();
  };
  return { save, restore, controller };
}

function PlaybackOptions({ prefs }: Readonly<{ prefs: Preferences }>) {
  const { save, restore, controller } = usePlaybackPreferences();
  const { state } = usePlayer();
  const voices = useVoices();
  const update = (patch: Partial<Preferences>) => save.mutate({ ...prefs, ...patch });
  const [confirming, setConfirming] = useState(false);
  const restoring = save.isPending && save.variables === 'playback';

  return (
    <>
      <fieldset disabled={restoring}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Default voice">
            {({ id }) => (
              <Select
                id={id}
                value={prefs.defaultVoiceId}
                onChange={(event) => {
                  update({ defaultVoiceId: event.target.value });
                  void controller.setVoice(event.target.value);
                }}
              >
                {(voices.data ?? []).map((voice) => (
                  <option key={voice.id} value={voice.id} disabled={!voice.available}>
                    {voice.name} · {voice.language}
                    {voice.available ? '' : ' (not installed)'}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Playback speed" hint="Changes how fast audio plays; pitch is preserved.">
            {({ id, describedBy }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                value={prefs.playbackRate}
                onChange={(event) => {
                  const rate = Number(event.target.value);
                  update({ playbackRate: rate });
                  controller.setRate(rate);
                }}
              >
                {SPEEDS.map((speed) => (
                  <option key={speed} value={speed}>
                    {speed}×
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium" id="pace-label">
                Speaking pace
              </span>
              <span className="text-muted tabular-nums">{prefs.pace.toFixed(2)}×</span>
            </div>
            <Slider
              label="Speaking pace"
              min={0.7}
              max={1.4}
              step={0.05}
              value={prefs.pace}
              valueText={(value) => `${value.toFixed(2)} times`}
              onChange={(pace) => update({ pace })}
              onCommit={(pace) => void controller.setPace(pace)}
            />
            <p className="text-[13px] text-muted">
              How quickly supported voices speak. New audio is generated when it changes.
            </p>
          </div>
          <Field label="Export format">
            {({ id }) => (
              <Select
                id={id}
                value={prefs.exportFormat}
                onChange={(event) => update({ exportFormat: event.target.value as 'mp3' | 'wav' })}
              >
                <option value="mp3">MP3 (smaller)</option>
                <option value="wav">WAV (lossless)</option>
              </Select>
            )}
          </Field>
        </div>
        <div className="mt-5 flex flex-col gap-5 border-t border-line pt-5">
          <Field
            label="Play each sentence"
            hint="Applies in this window until you close or reload it."
          >
            {({ id, describedBy }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                value={state.sentenceRepetitions}
                onChange={(event) => {
                  const times = SENTENCE_REPETITIONS.find(
                    (count) => String(count) === event.target.value,
                  );
                  if (times) controller.setSentenceRepetitions(times);
                }}
              >
                {SENTENCE_REPETITIONS.map((count) => (
                  <option key={count} value={count}>
                    {count === 1 ? 'Once' : count + ' times'}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Switch
            checked={prefs.autoScroll}
            onCheckedChange={(autoScroll) => update({ autoScroll })}
            label="Follow along while listening"
            description="Keep the sentence being spoken in view."
          />
        </div>
      </fieldset>
      <div className="mt-5 flex flex-col items-start gap-2 border-t border-line pt-4">
        <Button
          onClick={() => {
            save.reset();
            setConfirming(true);
          }}
          loading={restoring}
          disabled={save.isPending}
        >
          Restore playback defaults
        </Button>
        <ConfirmDialog
          open={confirming}
          onOpenChange={(open) => {
            if (!restoring) setConfirming(open);
          }}
          title="Restore playback defaults?"
          description="Restore playback speed, speaking pace, repeat, skip interval and export format."
          confirmLabel="Restore playback"
          destructive={false}
          busy={restoring}
          onConfirm={() => void restore(() => setConfirming(false), 'playback')}
        />
        <p className="text-[13px] text-muted">
          Restores the shared playback and export preferences.
        </p>
        {save.isSuccess && save.variables === 'playback' ? (
          <StatusRegion>Playback defaults restored.</StatusRegion>
        ) : null}
        {save.isError ? <FailureBanner error={save.error} /> : null}
      </div>
    </>
  );
}
