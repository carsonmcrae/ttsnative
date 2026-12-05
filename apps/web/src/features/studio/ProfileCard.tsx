// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: One custom voice profile in Voice Studio.
 * Scope: Name, kind (quick, studio or designed), source, length, creation date, consent timestamp, what is
 *   stored; play the stored reference, choose the delivery, a studio voice's speaking styles and
 *   fine-tune, rename, use for reading, share it as a .ttsvoice file, make a matched voice while the
 *   cloning engine isn't installed, and permanent deletion with an explicit confirmation. On a paired
 *   phone or tablet only "Use for reading" is offered: the
 *   recording, the controls that change the voice and sharing stay on the computer (LAN mode
 *   refuses them).
 * Does NOT belong: Creation (the wizards).
 */
import { Check, Pencil, Play, Square, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { operationCallback } from '@/lib/operationSounds';
import {
  useDeleteProfile,
  usePreferences,
  useSavePreferences,
  useUpdateProfile,
} from '@/api/queries';
import type { VoiceProfile } from '@/api/types';
import { DESIGNER_ENGINE_LABEL } from '@/api/voiceDesignerQueries';
import { Button, IconButton } from '@/components/ui/Button';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { Badge } from '@/components/ui/Feedback';
import { Field, Input } from '@/components/ui/Field';
import { useToast } from '@/components/ui/Toast';
import { usePlayer } from '@/features/player/PlayerProvider';
import { useReadingVoice } from '@/features/player/useReadingVoice';
import { formatRelativeDate } from '@/lib/format';
import { onThisComputer } from '@/features/lan/LanIndicator';
import { MatchedVoiceButton } from './MatchedVoice';
import { DeliveryPicker } from './TestStep';
import { useClipPlayer } from './useClipPlayer';
import { ShareVoiceButton } from './VoiceSharing';
import { VoiceStyles } from './VoiceStyles';
import { VoiceTuning } from './VoiceTuning';

function describe(profile: VoiceProfile): string {
  if (profile.kind === 'designed') return 'Synthetic narration voice';
  if (profile.kind === 'studio')
    return `Studio voice · ${Math.max(Math.round(profile.durationS / 60), 1)} min of recordings`;
  return `${profile.durationS.toFixed(0)} s ${profile.source === 'import' ? 'imported clip' : 'recording'}`;
}

/** Plays the voice's private audition or reference recording, or stops it. */
function RecordingButton({
  profileId,
  designed,
}: Readonly<{ profileId: string; designed: boolean }>) {
  const reference = useClipPlayer();
  const url = `/api/voice-profiles/${profileId}/reference`;
  const playing = reference.playing === url;
  const playLabel = designed ? 'Play audition sample' : 'Play recording';
  return (
    <Button
      size="sm"
      icon={
        playing ? <Square size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />
      }
      onClick={() => reference.toggle(url)}
    >
      {playing ? 'Stop' : playLabel}
    </Button>
  );
}

/** Makes this the reading voice, or says that it is. */
function ReadingVoiceButton({
  voiceId,
  isDefault,
  engineReady,
  unavailableReason,
}: Readonly<{
  voiceId: string;
  isDefault: boolean;
  engineReady: boolean;
  unavailableReason: string;
}>) {
  const reading = useReadingVoice();
  return (
    <Button
      size="sm"
      variant={isDefault ? 'subtle' : 'ghost'}
      icon={isDefault ? <Check size={14} /> : undefined}
      disabled={isDefault || !engineReady}
      title={engineReady ? undefined : unavailableReason}
      onClick={() => reading.choose(voiceId)}
    >
      {isDefault ? 'Used for reading' : 'Use for reading'}
    </Button>
  );
}

function CloneSettings({ profile, here }: Readonly<{ profile: VoiceProfile; here: boolean }>) {
  return (
    <>
      {here ? <DeliveryPicker profile={profile} /> : null}
      {here ? <VoiceStyles profile={profile} /> : null}
      <VoiceTuning profile={profile} />
    </>
  );
}

function ProfileNotes({
  profile,
  designed,
}: Readonly<{ profile: VoiceProfile; designed: boolean }>) {
  return (
    <p className="text-xs leading-relaxed text-subtle">
      Stores: {profile.stores}
      {!designed && profile.consentedAt
        ? ` Consent confirmed ${new Date(profile.consentedAt).toLocaleDateString()}.`
        : null}
    </p>
  );
}

export function ProfileCard({
  profile,
  engineReady,
}: Readonly<{ profile: VoiceProfile; engineReady: boolean }>) {
  const remove = useDeleteProfile();
  const rename = useUpdateProfile();
  const preferences = usePreferences();
  const save = useSavePreferences();
  const toast = useToast();
  const { controller, state } = usePlayer();
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile.name);
  const isDefault = preferences.data?.defaultVoiceId === profile.voiceId;
  const here = onThisComputer(); // a paired phone may only choose the voice for reading
  const designed = profile.kind === 'designed';
  const deleteDetails = designed
    ? 'This deletes the saved voice, its audition sample and cached audio from this computer. Your exported files are kept.'
    : "This deletes the voice's recordings, the profile and all cached audio generated with this voice from this computer. Files you exported are kept. It can't be undone.";

  const deleteProfile = () =>
    remove.mutate(profile.id, {
      onSuccess: () => {
        if (isDefault && preferences.data)
          save.mutate({ ...preferences.data, defaultVoiceId: 'kokoro:af_heart' });
        if (state.voiceId === profile.voiceId) void controller.setVoice('kokoro:af_heart');
        setConfirm(false);
        toast.notify(
          'success',
          `Deleted “${profile.name}”`,
          designed
            ? 'The saved voice and its cached audio were removed.'
            : 'The recording and its generated audio were removed.',
          'trash',
        );
      },
      onError: operationCallback('failed'),
    });

  return (
    <li className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-line bg-surface p-4 shadow-soft">
      <div className="flex items-start gap-3">
        <div
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success-soft text-sm font-semibold text-success"
          aria-hidden="true"
        >
          {profile.name.slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 font-medium">
            <span className="truncate">{profile.name}</span>
            {profile.kind === 'studio' ? <Badge tone="success">Studio</Badge> : null}
            {designed ? <Badge tone="success">Designed</Badge> : null}
            {profile.source === 'shared' ? <Badge>Shared</Badge> : null}
            {isDefault ? <Badge tone="accent">Reading voice</Badge> : null}
          </h3>
          <p className="text-[13px] text-muted">
            {describe(profile)} · created {formatRelativeDate(profile.createdAt).toLowerCase()}
          </p>
        </div>
        {here ? (
          <>
            <IconButton
              label={`Rename ${profile.name}`}
              icon={<Pencil size={15} />}
              size="sm"
              onClick={() => setEditing(true)}
            />
            <IconButton
              label={`Delete ${profile.name}`}
              icon={<Trash2 size={15} />}
              size="sm"
              onClick={() => setConfirm(true)}
            />
          </>
        ) : null}
      </div>
      <ProfileNotes profile={profile} designed={designed} />
      {engineReady && !designed ? <CloneSettings profile={profile} here={here} /> : null}
      <div className="flex flex-wrap gap-2">
        {here ? <RecordingButton profileId={profile.id} designed={designed} /> : null}
        <ReadingVoiceButton
          voiceId={profile.voiceId}
          isDefault={isDefault}
          engineReady={engineReady}
          unavailableReason={
            designed
              ? `Install ${DESIGNER_ENGINE_LABEL} to use this voice`
              : 'Install the optional cloning engine to use this cloned voice'
          }
        />
        {here && !engineReady && !designed ? <MatchedVoiceButton profile={profile} /> : null}
        {here && !designed ? <ShareVoiceButton profile={profile} /> : null}
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Permanently delete “${profile.name}”?`}
        description={deleteDetails}
        confirmLabel="Delete voice"
        busy={remove.isPending}
        onConfirm={deleteProfile}
      />
      <Dialog
        open={editing}
        onOpenChange={setEditing}
        title="Rename voice"
        size="sm"
        footer={
          <>
            <Button onClick={() => setEditing(false)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!name.trim()}
              loading={rename.isPending}
              onClick={() =>
                rename.mutate(
                  { id: profile.id, name: name.trim() },
                  { onSuccess: () => setEditing(false) },
                )
              }
            >
              Save
            </Button>
          </>
        }
      >
        <Field label="Voice name">
          {({ id }) => (
            <Input
              id={id}
              value={name}
              maxLength={60}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
      </Dialog>
    </li>
  );
}
