// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Connect annotation indicators and document actions to one reader.
 * Scope: Host-only affordances, selected text actions, and comment links from global search.
 * Does NOT belong: Revision forms or persistence.
 */
import { FileDown, History, MessageSquare, PenLine } from 'lucide-react';
import { useCallback, useMemo, useState, type RefObject } from 'react';
import { useDocumentComments } from '@/api/documentEditorQueries';
import { useSection } from '@/api/queries';
import { Button } from '@/components/ui/Button';
import { onThisComputer } from '@/features/lan/LanIndicator';
import type { DocumentTool } from './ReaderDocumentTools';
import { readerPassages, readerSelection, type PassageSelection } from './readerPassages';

type OpenTool = (tool: DocumentTool) => void;

export function DocumentToolButtons({
  sectionIndex,
  onOpen,
}: Readonly<{ sectionIndex: number; onOpen: OpenTool }>) {
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        icon={<PenLine size={14} />}
        onClick={() => onOpen({ mode: 'edit', sectionIndex, selection: null })}
      >
        Edit text
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon={<History size={14} />}
        onClick={() => onOpen({ mode: 'history', sectionIndex })}
      >
        Edit history
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon={<FileDown size={14} />}
        onClick={() => onOpen({ mode: 'export', sectionIndex })}
      >
        Export document
      </Button>
    </>
  );
}

export function DocumentCommentsButton({
  count,
  onOpen,
}: Readonly<{ count: number; onOpen: () => void }>) {
  return (
    <Button variant="ghost" size="sm" icon={<MessageSquare size={14} />} onClick={onOpen}>
      Comments{count ? ' (' + count + ')' : ''}
    </Button>
  );
}

export function useDocumentTools({
  documentId,
  viewed,
  requested,
  textRoot,
  onBeforeOpen,
  onClearRequest,
}: Readonly<{
  documentId: string;
  viewed: number;
  requested: string | null;
  textRoot: RefObject<HTMLElement | null>;
  onBeforeOpen: () => void;
  onClearRequest: () => void;
}>) {
  const [tool, setTool] = useState<DocumentTool | null>(null);
  const [showIndicators, setShowIndicators] = useState(true);
  const local = onThisComputer();
  const comments = useDocumentComments(documentId, local);
  const section = useSection(local ? documentId : undefined, viewed);
  const passages = useMemo(() => readerPassages(section.data?.segments ?? []), [section.data]);
  const indicators = useMemo(() => {
    const byIndex = new Map<number, string[]>();
    if (!local || !showIndicators) return byIndex;
    for (const comment of comments.data ?? []) {
      if (comment.detached || comment.segmentIndex === null) continue;
      const visible = byIndex.get(comment.segmentIndex) ?? [];
      visible.push(comment.id);
      byIndex.set(comment.segmentIndex, visible);
    }
    return byIndex;
  }, [comments.data, local, showIndicators]);

  const open = useCallback(
    (target: DocumentTool) => {
      onBeforeOpen();
      setTool(target);
    },
    [onBeforeOpen],
  );
  const openComments = useCallback(
    (id: string | null = null) => {
      open({ mode: 'comments', sectionIndex: viewed, selection: null, requested: id });
    },
    [open, viewed],
  );
  const close = () => {
    onClearRequest();
    setTool(null);
  };

  const selectionActions = (indexes: readonly number[]) => {
    const containsSelection = passages.some(
      ({ segments }) =>
        segments.some(({ index }) => index === indexes[0]) &&
        segments.some(({ index }) => index === indexes.at(-1)),
    );
    if (!containsSelection) return null;
    const applySelection = (act: (selection: PassageSelection) => void) => {
      if (!textRoot.current) return;
      const selection = readerSelection(textRoot.current, passages, indexes);
      if (selection) act(selection);
    };
    return (
      <>
        <Button
          size="sm"
          icon={<PenLine size={14} />}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() =>
            applySelection((selection) => open({ mode: 'edit', sectionIndex: viewed, selection }))
          }
        >
          Edit selection
        </Button>
        <Button
          size="sm"
          icon={<MessageSquare size={14} />}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() =>
            applySelection((selection) =>
              open({
                mode: 'comments',
                sectionIndex: viewed,
                selection,
                requested: null,
              }),
            )
          }
        >
          Add a comment
        </Button>
      </>
    );
  };

  const linked = requested ? comments.data?.find((comment) => comment.id === requested) : null;
  const activeTool: DocumentTool | null =
    local && requested
      ? {
          mode: 'comments',
          sectionIndex: linked?.sectionIndex ?? viewed,
          selection: null,
          requested,
        }
      : tool;
  return {
    activeTool,
    passages,
    local,
    comments,
    contentComments: local
      ? { count: comments.data?.length ?? 0, open: () => openComments() }
      : undefined,
    indicators,
    showIndicators,
    setShowIndicators,
    open,
    openComments,
    close,
    selectionActions,
  };
}
