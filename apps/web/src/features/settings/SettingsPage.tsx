// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Choose one Settings category at a time.
 * Scope: Grouped responsive navigation, hash deep links, and preserving visited forms on this page.
 * Does NOT belong: Setting values or section internals.
 */
import {
  AudioLines,
  BookOpen,
  BotMessageSquare,
  Database,
  FileArchive,
  Fingerprint,
  Info,
  LibraryBig,
  Mic,
  MonitorSmartphone,
  Music2,
  PackagePlus,
  Palette,
  PlayCircle,
  SlidersHorizontal,
  TextCursorInput,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { buttonClasses } from '@/components/ui/Button';
import { Field, Select } from '@/components/ui/Field';
import { PageHeader } from '@/components/ui/Layout';
import { AssistantSection } from '@/features/assistant/AssistantSection';
import { PronunciationSection } from '@/features/pronunciation/PronunciationSection';
import { cn } from '@/lib/cn';
import { AudiobookshelfSection } from './AudiobookshelfSection';
import { DialogueSection } from './DialogueSection';
import { IncludedBooksSection } from './IncludedBooksSection';
import { LanSection } from './LanSection';
import { OptionalComponentsSection } from './OptionalComponentsSection';
import { AppearanceSection, PlaybackSection, useAppearancePreferences } from './PreferenceSections';
import { RestoreDefaults } from './RestoreDefaults';
import { SpeechApiSection } from './SpeechApiSection';
import {
  AboutSection,
  BackupSection,
  EnginesSection,
  MusicEffectsSection,
  PrivacySection,
  StorageSection,
} from './SystemSections';

const groups = [
  {
    id: 'preferences',
    label: 'Preferences',
    items: [
      { id: 'appearance', label: 'Appearance', icon: Palette, component: AppearanceSection },
      { id: 'playback', label: 'Playback', icon: PlayCircle, component: PlaybackSection },
      { id: 'pronunciation', label: 'Pronunciation', icon: Mic, component: PronunciationSection },
      {
        id: 'dialogue',
        label: 'Dialogue recognition',
        icon: TextCursorInput,
        component: DialogueSection,
      },
    ],
  },
  {
    id: 'library',
    label: 'Library & storage',
    items: [
      {
        id: 'included-books',
        label: 'Included books',
        icon: LibraryBig,
        component: IncludedBooksSection,
      },
      {
        id: 'music-effects',
        label: 'Music & sound effects',
        icon: Music2,
        component: MusicEffectsSection,
      },
      { id: 'storage', label: 'Storage', icon: Database, component: StorageSection },
      {
        id: 'backup-recovery',
        label: 'Backup & recovery',
        icon: FileArchive,
        component: BackupSection,
      },
    ],
  },
  {
    id: 'connections',
    label: 'Connections',
    items: [
      { id: 'lan', label: 'Phones & tablets', icon: MonitorSmartphone, component: LanSection },
      {
        id: 'audiobookshelf',
        label: 'Audiobookshelf',
        icon: BookOpen,
        component: AudiobookshelfSection,
      },
      { id: 'speech-api', label: 'Speech API', icon: AudioLines, component: SpeechApiSection },
      {
        id: 'local-assistant',
        label: 'Writing assistant',
        icon: BotMessageSquare,
        component: AssistantSection,
      },
    ],
  },
  {
    id: 'system',
    label: 'System',
    items: [
      {
        id: 'engines',
        label: 'Engines & models',
        icon: SlidersHorizontal,
        component: EnginesSection,
      },
      {
        id: 'optional-components',
        label: 'Optional components',
        icon: PackagePlus,
        component: OptionalComponentsSection,
      },
      { id: 'privacy', label: 'Privacy', icon: Fingerprint, component: PrivacySection },
      { id: 'about', label: 'About', icon: Info, component: AboutSection },
    ],
  },
] as const;

type Category = (typeof groups)[number]['items'][number];
const categories = groups.flatMap<Category>(({ items }) => items);

export default function SettingsPage() {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const appearance = useAppearancePreferences();
  const current = categories.find(({ id }) => hash === `#${id}`) ?? groups[0].items[0];
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set([current.id]));
  const panel = useRef<HTMLFieldSetElement>(null);
  const picker = useRef<HTMLSelectElement>(null);
  const address = (id: string) => ({ pathname, search, hash: `#${id}` });
  const CurrentIcon = current.icon;

  // Keep visited forms mounted so switching categories does not discard unsaved inputs.
  if (!visited.has(current.id)) setVisited(new Set([...visited, current.id]));

  useEffect(() => {
    // Arrow keys can change a native select before the user has finished choosing a section.
    if (document.activeElement === picker.current) return;
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: 'nearest' });
  }, [current.id]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10">
      <PageHeader
        title="Settings"
        actions={
          <>
            <Link to="/help" className={buttonClasses('secondary')}>
              Help & Tutorials
            </Link>
            <RestoreDefaults
              restoreAppearance={appearance.restore}
              restoreChrome={appearance.restoreChrome}
              restoreReading={appearance.restoreText}
            />
          </>
        }
      />
      <div className="grid min-w-0 gap-4 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-8">
        <nav aria-label="Settings sections" className="hidden self-start lg:grid lg:gap-5">
          {groups.map(({ id: groupId, label: groupLabel, items }) => {
            const heading = `settings-group-${groupId}`;
            return (
              <div key={groupId}>
                <h2 id={heading} className="mb-1 px-3 text-xs font-semibold text-muted">
                  {groupLabel}
                </h2>
                <ul aria-labelledby={heading} className="flex flex-col gap-1">
                  {items.map(({ id, label, icon: Icon }) => (
                    <li key={id}>
                      <Link
                        to={address(id)}
                        aria-current={id === current.id ? 'page' : undefined}
                        className={cn(
                          'flex min-h-11 items-center gap-3 rounded-[var(--radius-md)] border px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2',
                          id === current.id
                            ? 'border-accent bg-accent-soft text-accent-text'
                            : 'border-transparent text-muted hover:bg-surface-2 hover:text-text',
                        )}
                      >
                        <Icon size={18} className="shrink-0" aria-hidden="true" />
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
        <div className="lg:hidden">
          <Field label="Settings section">
            {({ id }) => (
              <div className="flex items-center gap-3">
                <CurrentIcon size={20} className="shrink-0 text-accent-text" aria-hidden="true" />
                <Select
                  ref={picker}
                  id={id}
                  value={current.id}
                  onChange={(event) => void navigate(address(event.target.value))}
                >
                  {groups.map(({ id: groupId, label: groupLabel, items }) => (
                    <optgroup key={groupId} label={groupLabel}>
                      {items.map(({ id: value, label }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              </div>
            )}
          </Field>
        </div>
        {categories.map(({ id, label, component: Category }) =>
          visited.has(id) ? (
            <fieldset
              key={id}
              ref={id === current.id ? panel : undefined}
              aria-label={`${label} settings`}
              hidden={id !== current.id}
              tabIndex={-1}
              className="m-0 min-w-0 scroll-mt-3 rounded-[var(--radius-md)] border-0 p-0 focus-visible:outline-2 focus-visible:outline-offset-4"
            >
              {id === 'appearance' ? <Category appearance={appearance} /> : <Category />}
            </fieldset>
          ) : null,
        )}
      </div>
    </div>
  );
}
