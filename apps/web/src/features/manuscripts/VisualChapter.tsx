// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Edit a chapter as formatted text with a restricted Tiptap schema.
 * Scope: Selection, formatting, paste, length validation, and reflecting outside source edits.
 * Does NOT belong: Persisting drafts, decoding arbitrary HTML, or enabling network resources.
 */
import { Editor, Extension, type JSONContent } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Plugin } from '@tiptap/pm/state';
import { Bold, Heading2, Italic, List, ListOrdered, Redo2, Undo2 } from 'lucide-react';
import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { appendDictation, DictationButton } from '@/components/ui/DictationButton';
import { EDITOR_TAB_HINT, editorTabMode } from '@/lib/editorTab';
import { chapterExtensions, visualMarkdown } from './chapterMarkdown';
import { CHAPTER_TEXT_LIMIT } from './manuscriptData';
import { indentVisualChapter } from './visualIndent';

const formatActions = [
  {
    label: 'Bold',
    Icon: Bold,
    mark: 'bold',
    run: (editor: Editor) => editor.commands.toggleBold(),
  },
  {
    label: 'Italic',
    Icon: Italic,
    mark: 'italic',
    run: (editor: Editor) => editor.commands.toggleItalic(),
  },
  {
    label: 'Heading',
    Icon: Heading2,
    mark: 'heading',
    run: (editor: Editor) => editor.commands.toggleHeading({ level: 2 }),
  },
  {
    label: 'Bulleted list',
    Icon: List,
    mark: 'bulletList',
    run: (editor: Editor) => editor.commands.toggleBulletList(),
  },
  {
    label: 'Numbered list',
    Icon: ListOrdered,
    mark: 'orderedList',
    run: (editor: Editor) => editor.commands.toggleOrderedList(),
  },
] as const;
const historyActions = [
  { label: 'Undo', Icon: Undo2, mark: 'undo', run: (editor: Editor) => editor.commands.undo() },
  { label: 'Redo', Icon: Redo2, mark: 'redo', run: (editor: Editor) => editor.commands.redo() },
] as const;

const editorClass =
  'writing-editor min-h-64 rounded-lg border border-line px-4 py-3 font-serif leading-relaxed outline-none focus:border-accent ' +
  '[&_p+p]:mt-3 [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_h4]:text-base [&_h1,&_h2,&_h3,&_h4,&_h5,&_h6]:my-3 [&_h1,&_h2,&_h3,&_h4,&_h5,&_h6]:font-semibold ' +
  '[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_code]:font-mono [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:whitespace-pre';

function dictateIntoChapter(editor: Editor | null, passage: string) {
  if (!editor?.isEditable) return;
  // The ProseMirror selection stays available when the microphone button takes browser focus.
  const { $from, $to } = editor.state.selection;
  const before = $from.nodeBefore?.text?.slice(-1) ?? '';
  const after = $to.nodeAfter?.text ?? '';
  // Visit each whole whitespace run once, retaining runs that contain no line endings.
  const inline = passage.replace(/\s+/g, (run) => (/[\r\n]/.test(run) ? ' ' : run));
  const words = appendDictation(before, inline).slice(before.length);
  const space = /^[\p{L}\p{N}]/u.test(after) ? ' ' : '';
  const change = closeHistory(editor.state.tr).insertText(words + space);
  editor.view.dispatch(change);
}

export function VisualChapter({
  source,
  prepared,
  disabled,
  onChange,
}: Readonly<{
  source: string;
  prepared: JSONContent | undefined;
  disabled?: boolean | undefined;
  onChange: (source: string) => void;
}>) {
  const mount = useRef<HTMLDivElement>(null);
  const view = useRef<Editor | null>(null);
  const fieldId = useId();
  const initial = useRef(prepared);
  const lastChange = useRef(source);
  const [pressed, setPressed] = useState<string[]>([]);
  const [limited, setLimited] = useState(false);
  const [tabMode] = useState(editorTabMode);
  const updateSource = useEffectEvent((editor: Editor) => {
    const value = visualMarkdown(editor.state.doc);
    lastChange.current = value;
    setLimited(false);
    onChange(value);
  });

  useLayoutEffect(() => {
    const limit = Extension.create({
      name: 'chapterLengthLimit',
      addProseMirrorPlugins() {
        return [
          new Plugin({
            filterTransaction(tr) {
              if (tr.docChanged && visualMarkdown(tr.doc).length > CHAPTER_TEXT_LIMIT) {
                setLimited(true);
                return false;
              }
              return true;
            },
          }),
        ];
      },
    });
    const editor = new Editor({
      element: mount.current!,
      extensions: [...chapterExtensions, limit],
      // Mounting visual mode always starts with a checked document. Later edits reuse the view.
      content: initial.current!,
      editorProps: {
        attributes: {
          class: editorClass,
          id: fieldId,
          role: 'textbox',
          'aria-label': 'Chapter text',
          'aria-describedby': `${fieldId}-tab-hint`,
          'aria-multiline': 'true',
        },
        handleDOMEvents: {
          keydown(_current, event) {
            const direction = tabMode.handle(event);
            if (direction) indentVisualChapter(editor, direction === 'outdent');
            return event.defaultPrevented;
          },
          blur() {
            tabMode.reset();
            return false;
          },
          paste(current, event) {
            event.preventDefault();
            const plain = event.clipboardData?.getData('text/plain');
            if (plain) current.pasteText(plain, event);
            return true;
          },
          drop(_current, event) {
            event.preventDefault();
            return true;
          },
        },
      },
      onTransaction: ({ editor: current }) => {
        setPressed(
          formatActions.filter(({ mark }) => current.isActive(mark)).map(({ mark }) => mark),
        );
      },
      onUpdate: ({ editor: current }) => updateSource(current),
    });
    view.current = editor;
    return () => {
      view.current = null;
      editor.destroy();
    };
  }, [fieldId, tabMode]);

  useLayoutEffect(() => {
    view.current?.setEditable(!disabled, false);
  }, [disabled]);

  useLayoutEffect(() => {
    if (prepared && source !== lastChange.current) {
      lastChange.current = source;
      view.current?.commands.setContent(prepared, { emitUpdate: false });
    }
  }, [source, prepared]);

  return (
    <div className="flex flex-col gap-2">
      <div className="writing-chapter-tools contents">
        <fieldset aria-label="Chapter formatting" className="flex min-w-0 flex-wrap gap-1">
          {[...formatActions, ...historyActions].map(({ label, Icon, mark, run }) => (
            <Button
              key={label}
              size="sm"
              variant="ghost"
              icon={<Icon aria-hidden="true" size={15} />}
              disabled={disabled}
              aria-pressed={mark === 'undo' || mark === 'redo' ? undefined : pressed.includes(mark)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                const editor = view.current!;
                editor.view.focus();
                run(editor);
              }}
            >
              {label}
            </Button>
          ))}
        </fieldset>
        {disabled ? null : (
          <DictationButton
            controls={fieldId}
            onText={(passage) => dictateIntoChapter(view.current, passage)}
          />
        )}
      </div>
      <p id={`${fieldId}-tab-hint`} className="text-xs text-muted">
        {EDITOR_TAB_HINT}
      </p>
      <div ref={mount} />
      {limited ? (
        <output aria-label="Chapter length status" className="text-sm text-muted">
          This change would exceed the chapter length limit.
        </output>
      ) : null}
    </div>
  );
}
