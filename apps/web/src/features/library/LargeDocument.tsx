// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Let the reader decide whether to add a large document on this computer.
 * Scope: One decision per file, optional EPUB sections and cancellation during review.
 * Does NOT belong: Archive safety checks, text measurement or file storage.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useRef, useState } from 'react';
import { api } from '@/api/client';
import { keys } from '@/api/queries';
import type { components } from '@/api/schema.gen';
import type { DocumentDetail } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { closeOnly, ConfirmDialog } from '@/components/ui/Dialog';
import { onThisComputer } from '@/features/lan/LanIndicator';

type Review = components['schemas']['LargeDocumentReview'];
type Decide = (selection: string | null) => void;

function LargeDocumentDialog({
  name,
  review,
  decide,
}: Readonly<{ name: string; review: Review; decide: Decide }>) {
  const [selected, setSelected] = useState<boolean[] | null>(null);
  const { characters, threshold, chapters } = review;
  return (
    <ConfirmDialog
      open
      size="lg"
      destructive={false}
      title="Add this large document?"
      onOpenChange={closeOnly(() => decide(null))}
      cancelLabel="Skip file"
      confirmLabel={selected ? 'Add selection' : 'Add whole document'}
      confirmDisabled={selected !== null && !selected.includes(true)}
      onConfirm={() => decide(selected ? selected.map(Number).join('') : '')}
      description={
        <div className="space-y-3">
          <p className="[overflow-wrap:anywhere]">
            <strong>{name}</strong> contains{' '}
            {characters === null
              ? `more than ${threshold.toLocaleString()}`
              : `about ${characters.toLocaleString()}`}{' '}
            characters of text.
          </p>
          <p>
            Adding and opening it may take several minutes, use extra memory and disk space, or fail
            if this computer runs low on resources. You can start listening wherever you like.
          </p>
          {chapters.length > 1 ? (
            <>
              <Button onClick={() => setSelected(selected ? null : chapters.map(() => false))}>
                {selected ? 'Use whole book' : 'Choose chapters'}
              </Button>
              {selected ? (
                <>
                  <p>
                    EPUB sections may split or combine chapters. Only your selection goes into the
                    reading copy. The original file stays complete in your library.
                  </p>
                  <p role="status">
                    {selected.filter(Boolean).length} of {chapters.length} sections selected
                  </p>
                  <fieldset className="max-h-56 overflow-y-auto rounded-lg border border-line p-2">
                    <legend className="sr-only">Sections in reading order</legend>
                    {chapters.map((title, index) => (
                      <label
                        key={index}
                        className="text-foreground flex cursor-pointer items-start gap-2 p-2 [overflow-wrap:anywhere]"
                      >
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={selected[index]}
                          onChange={() =>
                            setSelected(selected.map((value, i) => (i === index ? !value : value)))
                          }
                        />
                        {index + 1}. {title}
                      </label>
                    ))}
                  </fieldset>
                </>
              ) : null}
            </>
          ) : null}
        </div>
      }
    />
  );
}

export function useUploadDocument() {
  const client = useQueryClient();
  const active = useRef(false);
  const pending = useRef<Decide | null>(null);
  const [prompt, setPrompt] = useState<React.ReactNode>(null);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      pending.current?.(null);
    };
  }, []);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const send = <T,>(largeText?: string, epubSections?: string) =>
        api<T>('/api/documents/upload', {
          method: 'POST',
          query: { filename: file.name, largeText, epubSections },
          body: file,
        });
      const result = await send<DocumentDetail | Review>(onThisComputer() ? 'review' : undefined);
      if ('id' in result) return result;
      if (!active.current) return null;
      const choice = await new Promise<string | null>((resolve) => {
        pending.current = resolve;
        setPrompt(<LargeDocumentDialog name={file.name} review={result} decide={resolve} />);
      });
      pending.current = null;
      setPrompt(null);
      return choice === null ? null : send<DocumentDetail>(result.digest, choice || undefined);
    },
    onSuccess: (document) =>
      document ? client.invalidateQueries({ queryKey: keys.documents }) : undefined,
  });
  return { ...upload, prompt };
}
