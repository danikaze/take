import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FC } from 'react';

import { Card } from '@renderer/components/ui/card';
import { EmptyState } from '@renderer/components/ui/empty-state';
import { Input } from '@renderer/components/ui/input';
import { useAppConstants } from '@renderer/shared/app-constants';
import { useNavigation } from '@renderer/state/navigation';
import { useSetting } from '@renderer/state/settings';

import { ADVANCED_SECTION } from './settings-advanced';
import { APPEARANCE_SECTION } from './settings-appearance';
import { CONNECTIONS_SECTION } from './settings-connections';
import { FFMPEG_SECTION } from './settings-ffmpeg';
import { FILES_SECTION } from './settings-files';
import { SettingsNav } from './settings-nav';
import { PLAYBACK_SECTION } from './settings-playback';
import { sectionMatches } from './settings-section';
import type { SettingsSectionDef } from './settings-section';
import { SHORTCUTS_SECTION, shortcutsSection } from './settings-shortcuts';
import { STREAMS_SECTION } from './settings-streams';
import { SUBTITLES_SECTION } from './settings-subtitles';
import { UPDATES_SECTION } from './settings-updates';
import { useScrollSpy } from './use-scroll-spy';

/**
 * The settings sections, in display order — each one's manifest (id, nav
 * label, searchable rows, View) lives next to its component in
 * `private/settings-<section>.tsx` (see `settings-section.ts`). One entry
 * per group of IMPLEMENTED settings; the wireframe's other sections
 * join here together with their features.
 */
const SECTIONS = [
  APPEARANCE_SECTION,
  PLAYBACK_SECTION,
  FILES_SECTION,
  SUBTITLES_SECTION,
  STREAMS_SECTION,
  SHORTCUTS_SECTION,
  FFMPEG_SECTION,
  CONNECTIONS_SECTION,
  UPDATES_SECTION,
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
 * section component. A `section` navigation parameter scrolls the matching section into view.
 *
 * @returns The rendered Settings screen.
 */
export const SettingsScreen: FC = () => {
  const { activeScreen } = useNavigation();
  const requestedSection =
    activeScreen.screen === 'settings' ? activeScreen.section : undefined;
  const display = useAppConstants();
  const [shortcutOverrides] = useSetting('shortcuts');
  const [query, setQuery] = useState('');
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Partial<Record<SectionId, HTMLDivElement | null>>>(
    {}
  );

  const visibleSections = useMemo(
    () =>
      SECTIONS.map((section) =>
        section.id === SHORTCUTS_SECTION.id
          ? shortcutsSection(shortcutOverrides, display)
          : section
      ).filter((section) => sectionMatches(query, section)),
    [query, shortcutOverrides, display]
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

  /** Scrolls the settings column to a section without moving its ancestors. */
  const scrollToSection = useCallback(
    (id: SectionId, behavior: ScrollBehavior = 'smooth'): void => {
      const body = bodyRef.current;
      const section = sectionRefs.current[id];
      if (!body || !section) return;
      body.scrollTo({
        top:
          body.scrollTop +
          section.getBoundingClientRect().top -
          body.getBoundingClientRect().top,
        behavior,
      });
    },
    []
  );

  // Arriving with a section parameter: jump there once the sections have
  // rendered (an unknown id is ignored; a filtered-out one has no element).
  // Reads the ref directly — refs are stable, so the parameter is the only
  // dependency.
  useEffect(() => {
    if (requestedSection === undefined || !isSectionId(requestedSection)) {
      return;
    }
    scrollToSection(requestedSection, 'instant');
  }, [requestedSection, scrollToSection]);

  return (
    <section className="screen-body flex h-full flex-col overflow-clip">
      <h1 className="shrink-0 text-lg font-semibold text-ink">Settings</h1>
      <div className="flex min-h-0 grow gap-2">
        <Card className="max-h-full w-42 flex-none self-start">
          <div className="flex min-h-0 flex-col gap-3">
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
        </Card>
        <div
          ref={bodyRef}
          role="region"
          aria-label="Settings content"
          className="flex min-w-0 grow flex-col gap-2 overflow-y-auto overscroll-contain"
        >
          {visibleSections.length === 0 ? (
            <EmptyState
              title="No settings match"
              description={`Nothing matches “${query.trim()}” — more settings arrive with their features.`}
            />
          ) : (
            visibleSections.map(({ id, View }) => (
              <div
                key={id}
                ref={sectionRef(id)}
                data-active={id === activeSection || undefined}
                className="group/settings-section shrink-0"
              >
                <View query={query} />
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
};
