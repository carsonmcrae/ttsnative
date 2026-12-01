// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Manage the PC's imported music and effects.
 * Scope: Upload, preview, rename, tag, adjust, replace or remove the managed copy.
 * Does NOT belong: Binary validation and audio scheduling.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, describeError } from '@/api/client';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { StatusRegion } from '@/components/ui/Feedback';
import { Input, Select } from '@/components/ui/Field';
import { formatBytes, formatClock } from '@/lib/format';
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
    onSuccess: refresh,
  });
  return (
    <div className="grid gap-4 rounded-lg border border-line p-4">
      <p className="text-muted">
        {formatClock(item.durationSeconds)} · {formatBytes(item.sizeBytes)} ·{' '}
        {item.kind === 'music' ? 'Background music' : 'Sound effect'}
      </p>
      {item.available ? (
        // A user-supplied ambient soundtrack or cue has no caption track.
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <audio
          key={item.revision}
          aria-label={`Preview ${item.name}`}
          className="w-full"
          controls
          preload="none"
          src={audioUrl(item)}
        />
      ) : (
        <StatusRegion>
          The managed copy is missing. Replace it to restore playback and assignments.
        </StatusRegion>
      )}
      <form
        className="grid gap-3 sm:grid-cols-2"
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
        <label htmlFor="imported-media-name">
          Name
          <Input
            id="imported-media-name"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label htmlFor="imported-media-tags">
          Tags (comma-separated)
          <Input id="imported-media-tags" value={tags} onChange={(e) => setTags(e.target.value)} />
        </label>
        <label htmlFor="imported-media-volume">
          Default volume (%)
          <Input
            id="imported-media-volume"
            type="number"
            required
            min={0}
            max={100}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
          />
        </label>
        <label htmlFor="imported-media-fade">
          Fade-in (milliseconds)
          <Input
            id="imported-media-fade"
            type="number"
            required
            min={0}
            max={5000}
            value={fadeMs}
            onChange={(e) => setFadeMs(Number(e.target.value))}
          />
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} />
          <span>Loop during narration</span>
        </label>
        <Button type="submit" disabled={change.isPending}>
          Save audio settings
        </Button>
      </form>
      <MediaAssignment item={item} initialDocument={documentId} />
      <div className="grid gap-2 border-t border-line pt-3">
        <label htmlFor="imported-media-replace">
          Replace audio file
          <Input
            id="imported-media-replace"
            type="file"
            accept=".wav,audio/wav"
            disabled={change.isPending}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) setPending({ kind: 'replace', file });
              e.target.value = '';
            }}
          />
        </label>
        <Button
          className="justify-self-start"
          disabled={change.isPending}
          onClick={() => setPending({ kind: 'remove' })}
        >
          Remove imported item
        </Button>
      </div>
      {change.isError ? <p role="alert">{describeError(change.error)}</p> : null}
      {change.isSuccess ? <StatusRegion>Audio library updated.</StatusRegion> : null}
      {pending ? (
        <ConfirmDialog
          open
          onOpenChange={() => setPending(null)}
          title={
            pending.kind === 'replace' ? 'Replace the managed audio?' : 'Remove this imported item?'
          }
          description={
            pending.kind === 'replace'
              ? `Every assignment of “${item.name}” will play ${pending.file.name}. Its settings stay with it.`
              : `Remove “${item.name}” and all its playback assignments from TTSNative. Your original file stays on disk.`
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
    <section aria-labelledby="imported-audio-heading" className="grid gap-3 text-sm">
      <h3 id="imported-audio-heading" className="font-semibold">
        Imported music and sound effects
      </h3>
      <p className="text-muted">
        Import a mono or stereo 16-bit PCM WAV at 8–48 kHz, up to 24 MB. Music can run for 10
        minutes and effects for 1 minute. Imports play beside narration on this computer and paired
        devices. Audiobook exports contain narration only.
      </p>
      <label htmlFor="imported-media-kind">
        Import as
        <Select
          id="imported-media-kind"
          value={kind}
          onChange={(e) => setKind(e.target.value as MediaKind)}
        >
          <option value="music">Background music</option>
          <option value="effect">Sound effect</option>
        </Select>
      </label>
      <label htmlFor="imported-media-file">
        Import WAV file
        <Input
          id="imported-media-file"
          type="file"
          accept=".wav,audio/wav"
          disabled={upload.isPending}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload.mutate(file);
            e.target.value = '';
          }}
        />
      </label>
      {upload.isPending ? <StatusRegion>Importing audio…</StatusRegion> : null}
      {upload.isError || library.isError ? (
        <p role="alert">{describeError(upload.error ?? library.error)}</p>
      ) : null}
      {items.length ? (
        <label htmlFor="imported-media-item">
          Managed audio
          <Select
            id="imported-media-item"
            value={item?.id ?? ''}
            onChange={(e) => setChoice({ requested, id: e.target.value })}
          >
            <option value="">Choose an item</option>
            {items.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name} · {row.kind}
              </option>
            ))}
          </Select>
        </label>
      ) : null}
      {item ? (
        <MediaEditor key={item.id} item={item} documentId={params.get('document') ?? ''} />
      ) : null}
    </section>
  );
}
