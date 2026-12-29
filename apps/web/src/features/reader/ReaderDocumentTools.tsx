// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Route the reader's host-only document tools and sync a successful edit with playback.
 * Scope: Keep the viewed section independent of the player's current sentence across revisions.
 * Does NOT belong: Rendering the reading text or storing a revision.
 */
import { useQueryClient } from '@tanstack/react-query';
import {
  isIndentationOnly,
  useDocumentEdit,
  useDocumentEditor,
  type EditAction,
  type useDocumentComments,
} from '@/api/documentEditorQueries';
import { useSection } from '@/api/queries';
import type { DocumentDetail, EditorState } from '@/api/types';
import { usePlayer } from '@/features/player/PlayerProvider';
import { DocumentCommentsDialog } from './DocumentCommentsDialog';
import { DocumentEditDialog } from './DocumentEditDialog';
import { DocumentExportDialog } from './DocumentExportDialog';
import { DocumentHistoryDialog } from './DocumentHistoryDialog';
import { saveReaderRevision } from './readerRevisionPlayback';
import { readerPassages, type PassageSelection } from './readerPassages';

export type DocumentTool = { sectionIndex: number } & (
  | { mode: 'edit'; selection: PassageSelection | null }
  | { mode: 'comments'; selection: PassageSelection | null; requested: string | null }
  | { mode: 'history' }
  | { mode: 'export' }
);

interface ToolsProps {
  doc: DocumentDetail;
  defaultIndent?: boolean;
  comments: ReturnType<typeof useDocumentComments>;
  tool: DocumentTool;
  showIndicators: boolean;
  onShowIndicators: (show: boolean) => void;
  onCommentJump: (segment: number, section: number) => void;
  onClose: () => void;
}

export function useReaderRevision(doc: DocumentDetail, editor: EditorState | undefined) {
  const client = useQueryClient();
  const { controller } = usePlayer();
  const edit = useDocumentEdit(doc.id);
  return {
    ...edit,
    save: async (action: EditAction, done?: () => void, replayFrom?: number) => {
      const write = () => edit.mutateAsync(action);
      if (isIndentationOnly(action, editor)) {
        await write().then(done, () => undefined); // The mutation reports save errors in the dialog.
      } else {
        await saveReaderRevision(doc, controller, client, write, done, replayFrom);
      }
    },
  };
}

export function ReaderDocumentTools({
  doc,
  defaultIndent,
  comments,
  tool,
  showIndicators,
  onShowIndicators,
  onCommentJump,
  onClose,
}: Readonly<ToolsProps>) {
  const editor = useDocumentEditor(doc.id, tool.mode !== 'comments');
  const edit = useReaderRevision(doc, editor.data);
  const retry = () => void editor.refetch();
  const section = doc.sections[tool.sectionIndex];
  const needsText = tool.mode === 'edit' || tool.mode === 'comments';
  const sectionText = useSection(needsText ? doc.id : undefined, section?.index);
  if (!section) return null;
  const passages = readerPassages(sectionText.data?.segments ?? []);

  if (tool.mode === 'comments') {
    return (
      <DocumentCommentsDialog
        documentId={doc.id}
        comments={comments.data}
        loadingError={comments.error}
        retry={() => void comments.refetch()}
        sections={doc.sections}
        section={section}
        passages={passages}
        selection={tool.selection}
        requested={tool.requested}
        showIndicators={showIndicators}
        onShowIndicators={onShowIndicators}
        onJump={onCommentJump}
        onClose={onClose}
      />
    );
  }
  if (tool.mode === 'export') {
    return (
      <DocumentExportDialog
        doc={doc}
        editor={editor.data}
        error={editor.error}
        onRetry={retry}
        onClose={onClose}
      />
    );
  }
  if (tool.mode === 'history') {
    return (
      <DocumentHistoryDialog
        editor={editor.data}
        sections={doc.sections}
        sectionIndex={section.index}
        loadingError={editor.error}
        error={edit.error}
        busy={edit.isPending}
        onRetry={retry}
        onRestore={(body, done) => void edit.save({ mode: 'restore', body }, done)}
        onClose={onClose}
      />
    );
  }
  return (
    <DocumentEditDialog
      section={section}
      defaultIndent={defaultIndent ?? false}
      passages={passages}
      selection={tool.selection}
      version={editor.data?.version}
      loadingError={editor.error ?? sectionText.error}
      error={edit.error}
      busy={edit.isPending}
      onRetry={() => {
        retry();
        void sectionText.refetch();
      }}
      onSave={(body) => void edit.save({ mode: 'edit', body }, onClose)}
      onClose={onClose}
    />
  );
}
