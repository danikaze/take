import { clsx } from 'clsx';
import { useRef } from 'react';
import type { FC } from 'react';

import { SettingsAdvanced } from './settings-advanced';
import { SettingsAppearance } from './settings-appearance';
import { SettingsNav } from './settings-nav';
import { SettingsPlayback } from './settings-playback';
import { SettingsSubtitles } from './settings-subtitles';
import { useScrollSpy } from './use-scroll-spy';

/**
 * The settings sections, in display order: `id`/`label` drive the index
 * ({@link SettingsNav}) and the scroll spy; `View` renders the section's
 * group. One entry — and one `private/settings-<section>.tsx` component —
 * per group of IMPLEMENTED settings; the wireframe's other sections
 * (Files & output, …) join here together with their features.
 */
const SECTIONS = [
  { id: 'appearance', label: 'Appearance', View: SettingsAppearance },
  { id: 'playback', label: 'Playback', View: SettingsPlayback },
  { id: 'subtitles', label: 'Subtitles', View: SettingsSubtitles },
  { id: 'advanced', label: 'Advanced', View: SettingsAdvanced },
] as const;

/** Id of one settings section. */
type SectionId = (typeof SECTIONS)[number]['id'];

/** The section ids in document order (stable reference for the scroll spy). */
const SECTION_IDS = SECTIONS.map(({ id }) => id);

/**
 * The Settings screen: the section index on the left (scroll-to shortcuts
 * with a scroll-spy highlight), the settings groups on the right — one
 * screen-private component per section (see {@link SECTIONS}). Values read
 * and persist through `useSetting` inside each section component.
 *
 * @returns The rendered Settings screen.
 */
export const SettingsScreen: FC = () => {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Partial<Record<SectionId, HTMLDivElement | null>>>(
    {}
  );
  const activeSection = useScrollSpy(bodyRef, sectionRefs, SECTION_IDS);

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

  return (
    <section className="flex h-full min-h-0 flex-col p-4">
      <h1 className="mb-3.5 text-lg font-semibold text-ink">Settings</h1>
      <div className="flex min-h-0 max-w-3xl grow gap-4">
        <SettingsNav
          sections={SECTIONS}
          activeId={activeSection}
          onSelect={scrollToSection}
        />
        <div
          ref={bodyRef}
          className="flex min-w-0 grow flex-col gap-4 overflow-y-auto pr-1"
        >
          {SECTIONS.map(({ id, View }) => (
            <div key={id} ref={sectionRef(id)} className={sectionClass(id)}>
              <View />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
