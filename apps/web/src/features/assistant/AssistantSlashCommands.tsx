// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Discover and insert built-in assistant command templates.
 * Scope: Local catalog, search, keyboard selection, and draft-only insertion.
 * Does NOT belong: Submitting a command, granting permission, or running an action.
 */
import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorReference } from '@/components/ui/ErrorReference';
import { StatusRegion } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { reportError } from '@/lib/errorReports';
import { type AssistantSlashCommand, useAssistantCommandCatalog } from './queries';

export const SLASH_TEXT_LIMIT = 8128;

export function commandTextLimit(draft: string) {
  return draft.trimStart().startsWith('/') ? SLASH_TEXT_LIMIT : 600;
}

function slug(draft: string) {
  return draft.trimStart().split(/\s/u, 1)[0]!;
}

function hasArguments(draft: string, commands: AssistantSlashCommand[]) {
  const first = slug(draft);
  if (!draft.slice(first.length).trim()) return false;
  const name = first.slice(1).toLowerCase();
  return commands.some(({ id, aliases }) => name === id || aliases?.includes(name));
}

function commandPlaceholder(text: string) {
  let start = -1;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '[' && start === -1) start = index;
    if (character === ']' && start !== -1 && index > start + 1) {
      return { start, text: text.slice(start, index + 1) };
    }
    if (character === ']' || character === '\r' || character === '\n') start = -1;
  }
  return undefined;
}

function matchingGroups(commands: AssistantSlashCommand[], query: string) {
  const words = query.toLowerCase().trim().split(/\s+/u).filter(Boolean);
  const groups = new Map<string, AssistantSlashCommand[]>();
  for (const command of commands) {
    const text = [
      command.id,
      command.label,
      command.description,
      command.group,
      ...(command.aliases ?? []),
    ]
      .join(' ')
      .toLowerCase();
    if (!words.every((word) => text.includes(word))) continue;
    const group = groups.get(command.group);
    if (group) group.push(command);
    else groups.set(command.group, [command]);
  }
  return Array.from(groups, ([label, options]) => ({ label, options }));
}

export function useAssistantSlashCommands(
  enabled: boolean,
  draft: string,
  setDraft: (value: string) => void,
) {
  const [dismissed, setDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [chosen, setChosen] = useState<{
    slug: string;
    placeholder: string | undefined;
    usage: string | null | undefined;
  } | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const selection = useRef<{ start: number; end: number } | null>(null);
  const listId = useId();
  const leading = draft.trimStart();
  const editing = chosen?.slug === slug(leading) ? chosen : null;
  const searching = enabled && !editing && !dismissed && leading.startsWith('/');
  const catalog = useAssistantCommandCatalog(searching);
  const commands = catalog.data?.commands ?? [];
  const open = searching && !hasArguments(leading, commands);
  const placeholder =
    enabled && editing?.placeholder && draft.includes(editing.placeholder)
      ? editing.placeholder
      : undefined;
  const groups = open ? matchingGroups(commands, leading.slice(1)) : [];
  const matches = groups.flatMap(({ options }) => options);
  const active = matches[Math.min(activeIndex, matches.length - 1)];
  const optionId = (item: AssistantSlashCommand) => listId + '-' + item.id;

  useLayoutEffect(() => {
    const range = selection.current;
    if (!range) return;
    selection.current = null;
    input.current?.focus({ preventScroll: true });
    input.current?.setSelectionRange(range.start, range.end);
  }, [draft, chosen]);

  function change(value: string) {
    if (chosen?.slug !== slug(value)) setChosen(null);
    setDismissed(false);
    setActiveIndex(0);
    setDraft(value);
  }

  function browse() {
    change('/');
    input.current?.focus();
  }

  function choose(item: AssistantSlashCommand) {
    const text = item.insertText;
    const argument = commandPlaceholder(text);
    const start = argument?.start ?? text.length;
    selection.current = { start, end: start + (argument?.text.length ?? 0) };
    setChosen({ slug: slug(text), placeholder: argument?.text, usage: item.usage });
    setDraft(text);
  }

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (!open || event.nativeEvent.isComposing) return;
    // Run in capture so this Escape does not reach the assistant window's native close listener.
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
      input.current?.focus({ preventScroll: true });
      return;
    }
    if (event.target !== input.current) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (active) choose(active);
    } else if (active && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const offset = event.key === 'ArrowDown' ? 1 : -1;
      const next = (matches.indexOf(active) + offset + matches.length) % matches.length;
      setActiveIndex(next);
      document.getElementById(optionId(matches[next]!))?.scrollIntoView?.({ block: 'nearest' });
    }
  }

  return {
    input,
    listId,
    open,
    placeholder,
    usage: enabled ? editing?.usage : undefined,
    catalog,
    groups,
    active,
    optionId,
    change,
    browse,
    choose,
    keyDown,
  };
}

type MenuProps = Readonly<{ menu: ReturnType<typeof useAssistantSlashCommands> }>;

function SlashMenuContent({ menu }: MenuProps) {
  if (menu.catalog.isFetching) {
    return (
      <StatusRegion className="px-2 py-1.5 text-sm text-muted">Loading commands…</StatusRegion>
    );
  }
  if (menu.catalog.isError) {
    return (
      <div className="grid gap-1 px-2 py-1.5">
        <StatusRegion className="text-sm text-muted">Couldn’t load commands.</StatusRegion>
        <Button
          size="sm"
          className="justify-self-start"
          onClick={() => {
            menu.input.current?.focus({ preventScroll: true });
            void menu.catalog.refetch();
          }}
        >
          Retry commands
        </Button>
        <ErrorReference report={reportError(menu.catalog.error, 'query')} />
      </div>
    );
  }
  if (!menu.active) {
    return (
      <StatusRegion className="px-2 py-1.5 text-sm text-muted">No matching commands.</StatusRegion>
    );
  }
  return (
    <div
      id={menu.listId}
      role="listbox"
      aria-label="Slash commands"
      className="max-h-52 overflow-y-auto overscroll-contain"
    >
      {menu.groups.map(({ label, options }) => (
        <fieldset key={label} aria-label={label} className="min-w-0 p-1">
          <p aria-hidden="true" className="px-2 pt-1 text-xs font-medium text-muted">
            {label}
          </p>
          {options.map((item) => (
            <button
              key={item.id}
              id={menu.optionId(item)}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={item === menu.active}
              className={cn(
                'grid w-full gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-surface-2',
                item === menu.active && 'bg-accent-soft text-accent-text',
              )}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => menu.choose(item)}
            >
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-sm font-semibold">{item.label}</span>
                <span className="font-mono text-xs text-muted">/{item.id}</span>
                {item.requiresApproval ? (
                  <span className="text-xs text-muted">Review required</span>
                ) : null}
              </span>
              <span className="text-xs text-muted">{item.description}</span>
            </button>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

export function AssistantSlashMenu({ menu }: MenuProps) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface p-1 shadow-soft">
      <SlashMenuContent menu={menu} />
    </div>
  );
}
