// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Place a managed item in one document or section.
 * Scope: Select a scope, inspect the current placement, assign or clear.
 * Does NOT belong: Mixer switches and file management.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, describeError } from '@/api/client';
import { useDocument, useDocuments } from '@/api/queries';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Field';
import {
  arrangementKey,
  arrangementUrl,
  type Assignment,
  type ImportedMedia,
  useAssignedMedia,
} from './queries';

export function MediaAssignment({
  item,
  initialDocument,
}: Readonly<{ item: ImportedMedia; initialDocument: string }>) {
  const docs = useDocuments();
  const [id, setId] = useState(initialDocument);
  const [section, setSection] = useState('');
  const doc = useDocument(id || undefined);
  const sectionIndex = section === '' ? null : Number(section);
  const {
    assignments,
    isLoading,
    error: assignmentError,
  } = useAssignedMedia(id || undefined, sectionIndex ?? undefined);
  const current = assignments.find(
    (row) => row.media.kind === item.kind && row.sectionIndex === sectionIndex,
  );
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (mediaId: string | null) =>
      api<Assignment[]>(arrangementUrl(id), {
        method: 'PUT',
        json: { kind: item.kind, sectionIndex, mediaId },
      }),
    onSuccess: (rows) => client.setQueryData(arrangementKey(id), rows),
  });
  const error = [docs.error, doc.error, assignmentError, save.error].find(Boolean);
  return (
    <fieldset className="grid gap-2 border-t border-line pt-3" disabled={save.isPending}>
      <legend className="font-medium">Playback assignment</legend>
      <label>
        Document
        <Select
          value={id}
          onChange={(event) => {
            setId(event.target.value);
            setSection('');
            save.reset();
          }}
        >
          <option value="">Choose a document</option>
          {docs.data?.map((row) => (
            <option key={row.id} value={row.id}>
              {row.title}
            </option>
          ))}
        </Select>
      </label>
      {id ? (
        <>
          <label>
            Apply to
            <Select
              value={section}
              onChange={(event) => {
                setSection(event.target.value);
                save.reset();
              }}
            >
              <option value="">Entire document</option>
              {doc.data?.sections.map((row) => (
                <option key={row.index} value={row.index}>
                  {row.title}
                </option>
              ))}
            </Select>
          </label>
          <p className="text-muted">
            {current ? `Assigned here: ${current.media.name}` : 'No assignment at this scope.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={
                isLoading ||
                Boolean(assignmentError) ||
                !item.available ||
                current?.media.id === item.id
              }
              onClick={() => save.mutate(item.id)}
            >
              {current && current.media.id !== item.id ? 'Replace assignment' : 'Assign here'}
            </Button>
            {current?.media.id === item.id ? (
              <Button onClick={() => save.mutate(null)}>Clear assignment</Button>
            ) : null}
          </div>
        </>
      ) : null}
      {error ? <p role="alert">{describeError(error)}</p> : null}
    </fieldset>
  );
}
