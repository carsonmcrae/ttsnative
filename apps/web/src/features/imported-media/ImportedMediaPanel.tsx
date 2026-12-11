// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Manage the PC's imported music and effects.
 * Scope: Upload, preview, rename, tag, adjust, replace or remove the managed copy.
 * Does NOT belong: Binary validation and audio scheduling.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FailureBanner } from '@/components/ui/RecoverableError';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Banner, StatusRegion } from '@/components/ui/Feedback';
import { Checkbox, Field, Input, Select } from '@/components/ui/Field';
import { FilePicker } from '@/components/ui/FilePicker';
import { LargeFileWarning } from '@/components/ui/LargeFileWarning';
import { formatBytes, formatClock } from '@/lib/format';
import { announceOperation } from '@/lib/operationSounds';
import { MediaAssignment } from './MediaAssignment';
import {
  audioUrl,
  libraryKey,
  type ImportedMedia,
  type MediaKind,
  type MediaOptions,
  useImportedMedia,
} from './queries';

type Change = { kind: 'replace'; file: File } | { kind: 'remove' };

function useRefreshMedia() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: libraryKey }),
      client.invalidateQueries({ queryKey: ['media-assignments'] }),
      client.invalidateQueries({ queryKey: ['storage'] }),
      client.invalidateQueries({ queryKey: ['global-search'] }),
    ]);
}

function MediaEditor({ item, documentId }: Readonly<{ item: ImportedMedia; documentId: string }>) {
  const [name, setName] = useState(item.name);
  const [tags, setTags] = useState(item.tags.join(', '));
  const [volume, setVolume] = useState(item.volume);
  const [fadeMs, setFadeMs] = useState(item.fadeMs);
  const [loop, setLoop] = useState(item.loop);
  const [pending, setPending] = useState<Change | null>(null);
  const refresh = useRefreshMedia();
  const url = '/api/media/' + item.id;
  const change = useMutation({
    mutationFn: (action: MediaOptions | Change) => {
      if (!('kind' in action)) return api(url, { method: 'PATCH', json: action });
      if (action.kind === 'replace')
        return api(url + '/audio', { method: 'PUT', body: action.file });
      return api(url, { method: 'DELETE' });
    },
    onSettled: () => setPending(null),
    onSuccess: (_result, action) => {
      if ('kind' in action && action.kind === 'remove') announceOperation('deleted');
      return refresh();
    },
    onError: (_error, action) => {
      if ('kind' in action && action.kind === 'remove') announceOperation('failed');
    },
  });
  return (
    <div className="grid min-w-0 gap-4 rounded-[var(--radius-lg)] border border-line bg-surface p-3 sm:p-4">
      <div>
        <h4 className="font-semibold wrap-anywhere">{item.name}</h4>
        <p className="mt-0.5 text-xs text-muted">
          {formatClock(item.durationSeconds)} · {formatBytes(item.sizeBytes)} ·{' '}
          {item.kind === 'music' ? 'Background music' : 'Sound effect'}
        </p>
      </div>
      {item.available ? (
        // A user-supplied ambient soundtrack or cue has no caption track.
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <audio
          key={item.revision}
          aria-label={`Preview ${item.name}`}
          className="w-full max-w-md"
          controls
          preload="none"
          src={audioUrl(item)}
        />
      ) : (
        <Banner tone="warning">
          The managed copy is missing. Replace it to restore playback and assignments.
        </Banner>
      )}
      <form
        className="grid min-w-0 grid-cols-2 gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          change.mutate({
            name: name.trim(),
            tags: tags
              .split(',')
              .map((tag) => tag.trim())
              .filter(Boolean),
            volume,
            fadeMs,
            loop,
          });
        }}
      >
        <Field label="Name" className="col-span-2 min-w-0 sm:col-span-1">
          {({ id }) => (
            <Input
              id={id}
              required
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Field label="Tags (comma-separated)" className="col-span-2 min-w-0 sm:col-span-1">
          {({ id }) => (
            <Input id={id} value={tags} onChange={(event) => setTags(event.target.value)} />
          )}
        </Field>
        <Field label="Default volume (%)" className="max-w-36 min-w-0">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              required
              min={0}
              max={100}
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
            />
          )}
        </Field>
        <Field label="Fade-in (milliseconds)" className="max-w-36 min-w-0">
          {({ id }) => (
            <Input
              id={id}
              type="number"
              required
              min={0}
              max={5000}
              value={fadeMs}
              onChange={(event) => setFadeMs(Number(event.target.value))}
            />
          )}
        </Field>
        <div className="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-3">
          <Checkbox checked={loop} onCheckedChange={setLoop} label="Loop during narration" />
          <Button type="submit" disabled={change.isPending}>
            Save audio settings
          </Button>
        </div>
      </form>
      <MediaAssignment item={item} initialDocument={documentId} />
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <FilePicker
          label="Replace audio file"
          accept=".wav,audio/wav"
          disabled={change.isPending}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) setPending({ kind: 'replace', file });
            event.currentTarget.value = '';
          }}
        />
        <Button
          variant="ghost"
          disabled={change.isPending}
          onClick={() => setPending({ kind: 'remove' })}
        >
          Remove imported item
        </Button>
      </div>
      {change.isError ? <FailureBanner error={change.error} /> : null}
      {change.isSuccess ? <StatusRegion>Audio library updated.</StatusRegion> : null}
      {pending ? (
        <ConfirmDialog
          open
          onOpenChange={() => setPending(null)}
          title={
            pending.kind === 'replace' ? 'Replace the managed audio?' : 'Remove this imported item?'
          }
          description={
            pending.kind === 'replace' ? (
              <div className="grid gap-3">
                <p>
                  Every assignment of “{item.name}” will play {pending.file.name}. Its settings stay
                  with it.
                </p>
                <LargeFileWarning bytes={pending.file.size} />
              </div>
            ) : (
              `Remove “${item.name}” and all its playback assignments from TTSNative. Your original file stays on disk.`
            )
          }
          confirmLabel={pending.kind === 'replace' ? 'Replace audio' : 'Remove item'}
          busy={change.isPending}
          onConfirm={() => change.mutate(pending)}
        />
      ) : null}
    </div>
  );
}

export function ImportedMediaPanel() {
  const [params] = useSearchParams();
  const requested = params.get('media') ?? '';
  const [choice, setChoice] = useState<{ requested: string; id: string }>();
  const selected = choice?.requested === requested ? choice.id : requested;
  const library = useImportedMedia();
  const items = Array.isArray(library.data) ? library.data : [];
  const item = items.find((row) => row.id === selected);
  const [kind, setKind] = useState<MediaKind>('music');
  const refresh = useRefreshMedia();
  const upload = useMutation({
    mutationFn: (file: File) =>
      api<ImportedMedia>('/api/media', {
        method: 'POST',
        query: {
          kind,
          name: (file.name.replace(/\.wav$/i, '').trim() || 'Imported audio').slice(0, 100),
        },
        body: file,
      }),
    onSuccess: async (row) => {
      setChoice({ requested, id: row.id });
      await refresh();
    },
  });
  return (
    <div className="grid min-w-0 gap-5 text-sm">
      <section className="grid gap-3" aria-labelledby="audio-import-heading">
        <div>
          <h3 id="audio-import-heading" className="font-semibold">
            Import audio
          </h3>
          <p id="audio-import-limits" className="mt-1 max-w-prose text-muted">
            Use a standard 16-bit PCM WAV at 8–48 kHz, mono or stereo, up to 4 GiB. TTSNative needs
            room for two copies during import.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Import as" className="min-w-44">
            {({ id }) => (
              <Select
                id={id}
                value={kind}
                disabled={upload.isPending}
                onChange={(event) => setKind(event.target.value as MediaKind)}
              >
                <option value="music">Background music</option>
                <option value="effect">Sound effect</option>
              </Select>
            )}
          </Field>
          <FilePicker
            label="Import WAV file"
            variant="primary"
            accept=".wav,audio/wav"
            aria-describedby="audio-import-limits"
            disabled={upload.isPending}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) upload.mutate(file);
              event.currentTarget.value = '';
            }}
          />
        </div>
        <LargeFileWarning bytes={upload.variables?.size} />
        {upload.isPending ? <StatusRegion>Importing audio…</StatusRegion> : null}
        {upload.isError ? <FailureBanner error={upload.error} /> : null}
      </section>
      <section
        className="grid min-w-0 gap-3 border-t border-line pt-4"
        aria-labelledby="audio-library-heading"
      >
        <div>
          <h3 id="audio-library-heading" className="font-semibold">
            Manage audio
          </h3>
          <p className="mt-1 max-w-prose text-muted">
            Assign audio to play alongside narration on this computer and paired devices. Audiobook
            exports contain narration only.
          </p>
        </div>
        {library.isError ? <FailureBanner error={library.error} /> : null}
        {items.length ? (
          <Field label="Managed audio" className="max-w-md min-w-0">
            {({ id }) => (
              <Select
                id={id}
                className="truncate"
                value={item?.id ?? ''}
                onChange={(event) => setChoice({ requested, id: event.target.value })}
              >
                <option value="">Choose an item</option>
                {items.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name} · {row.kind === 'music' ? 'Music' : 'Sound effect'}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : (
          library.isSuccess && <p className="text-muted">No imported audio yet.</p>
        )}
        {item ? (
          <MediaEditor key={item.id} item={item} documentId={params.get('document') ?? ''} />
        ) : null}
      </section>
    </div>
  );
}
