import { clsx } from 'clsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FC } from 'react';

import { EmptyState } from '@renderer/components/ui/empty-state';
import { Input } from '@renderer/components/ui/input';
import { useNavigation } from '@renderer/state/navigation';

import { ADVANCED_SECTION } from './settings-advanced';
import { APPEARANCE_SECTION } from './settings-appearance';
import { SettingsNav } from './settings-nav';
import { PLAYBACK_SECTION } from './settings-playback';
import { sectionMatches } from './settings-section';
import type { SettingsSectionDef } from './settings-section';
import { SUBTITLES_SECTION } from './settings-subtitles';
import { useScrollSpy } from './use-scroll-spy';

/**
 * The settings sections, in display order — each one's manifest (id, nav
 * label, searchable rows, View) lives next to its component in
 * `private/settings-<section>.tsx` (see `settings-section.ts`). One entry
 * per group of IMPLEMENTED settings; the wireframe's other sections
 * (Files & output, …) join here together with their features.
 */
const SECTIONS = [
  APPEARANCE_SECTION,
  PLAYBACK_SECTION,
  SUBTITLES_SECTION,
  ADVANCED_SECTION,
] as const satisfies readonly SettingsSectionDef[];

/** Id of one settings section. */
type SectionId = (typeof SECTIONS)[number]['id'];

/** Whether an untrusted id (the navigation's `section` parameter) names a section. */
const isSectionId = (id: string): id is SectionId =>
  SECTIONS.some((section) => section.id === id);

/**
 * The Settings screen: the section index on the left (scroll-to shortcuts
 * with a scroll-spy highlight) above a text filter, the settings groups on
 * the right — one screen-private component per section (see
 * {@link SECTIONS}). The filter matches each section's declared row texts:
 * non-matching sections leave the index and the body, and a matching
 * section shows only its matching rows (all of them when its label is what
 * matched). Values read and persist through `useSetting` inside each
 * section component. Opened with a `section` parameter (see
 * `state/navigation.ts` — the status bar's ffmpeg warning lands on
 * Advanced), the screen scrolls that section into view on arrival.
 *
 * @returns The rendered Settings screen.
 */
export const SettingsScreen: FC = () => {
  const { activeScreen } = useNavigation();
  const requestedSection =
    activeScreen.screen === 'settings' ? activeScreen.section : undefined;
  const [query, setQuery] = useState('');
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Partial<Record<SectionId, HTMLDivElement | null>>>(
    {}
  );

  const visibleSections = useMemo(
    () => SECTIONS.filter((section) => sectionMatches(query, section)),
    [query]
  );
  const visibleIds = useMemo(
    () => visibleSections.map(({ id }) => id),
    [visibleSections]
  );
  const activeSection = useScrollSpy(bodyRef, sectionRefs, visibleIds);

  /** Ref callback storing one section's wrapper element for scroll-to. */
  const sectionRef = (id: SectionId) => (element: HTMLDivElement | null) => {
    sectionRefs.current[id] = element;
  };

  /**
   * The section wrapper's classes: an accent bar mirroring the index's
   * highlight marks the section currently in view (see {@link useScrollSpy}).
   */
  const sectionClass = (id: SectionId): string =>
    clsx(
      'border-l-2 pl-3',
      id === activeSection ? 'border-accent' : 'border-transparent'
    );

  /** Scrolls the picked section into view (the scroll spy tracks it from there). */
  const scrollToSection = (id: SectionId): void => {
    sectionRefs.current[id]?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  // Arriving with a section parameter: jump there once the sections have
  // rendered (an unknown id is ignored; a filtered-out one has no element).
  // Reads the ref directly — refs are stable, so the parameter is the only
  // dependency.
  useEffect(() => {
    if (requestedSection === undefined || !isSectionId(requestedSection)) {
      return;
    }
    sectionRefs.current[requestedSection]?.scrollIntoView({ block: 'start' });
  }, [requestedSection]);

  return (
    <section className="flex h-full min-h-0 flex-col p-4">
      <h1 className="mb-3.5 text-lg font-semibold text-ink">Settings</h1>
      <div className="flex min-h-0 max-w-3xl grow gap-4">
        <div className="flex w-42 flex-none flex-col gap-3">
          <SettingsNav
            sections={visibleSections}
            activeId={activeSection}
            onSelect={scrollToSection}
          />
          <Input
            type="search"
            size="sm"
            placeholder="Filter settings…"
            value={query}
            onChange={setQuery}
          />
        </div>
        <div
          ref={bodyRef}
          className="flex min-w-0 grow flex-col gap-4 overflow-y-auto pr-1"
        >
          {visibleSections.length === 0 ? (
            <EmptyState
              title="No settings match"
              description={`Nothing matches “${query.trim()}” — more settings arrive with their features.`}
            />
          ) : (
            visibleSections.map(({ id, View }) => (
              <div key={id} ref={sectionRef(id)} className={sectionClass(id)}>
                <View query={query} />
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
};
