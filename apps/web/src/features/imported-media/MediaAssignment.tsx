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
import { Banner } from '@/components/ui/Feedback';
import { Field, Select } from '@/components/ui/Field';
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
    <fieldset className="min-w-0 border-t border-line" disabled={save.isPending}>
      <legend className="pr-2 font-semibold">Playback assignment</legend>
      <div className="grid max-w-2xl gap-3 pt-2 sm:grid-cols-2">
        <Field label="Document" className="min-w-0">
          {({ id: inputId }) => (
            <Select
              id={inputId}
              className="truncate"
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
          )}
        </Field>
        {id ? (
          <Field label="Apply to" className="min-w-0">
            {({ id: inputId }) => (
              <Select
                id={inputId}
                className="truncate"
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
            )}
          </Field>
        ) : null}
      </div>
      {id ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 wrap-anywhere text-muted">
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
              <Button variant="ghost" onClick={() => save.mutate(null)}>
                Clear assignment
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {error ? (
        <Banner className="mt-3" tone="error">
          {describeError(error)}
        </Banner>
      ) : null}
    </fieldset>
  );
}
