import { useEffect, useState } from 'react';
import type { RefObject } from 'react';

/**
 * How far (px) below the container's top edge a section's top may sit and
 * still count as the section "in view".
 */
const SPY_OFFSET = 40;

/**
 * Computes which section is currently in view: the last one whose top has
 * passed the container's reading line ({@link SPY_OFFSET}), the final one
 * when the container is scrolled to the bottom (its top may never reach the
 * line), and `null` when the container doesn't scroll at all — every section
 * is in view, so highlighting one would be arbitrary.
 *
 * @param container - The scrollable element holding the sections.
 * @param sections - The section elements, keyed by id.
 * @param ids - The section ids, in document order.
 * @returns The id of the section in view, or `null` when nothing scrolls.
 */
function computeActiveSection<T extends string>(
  container: HTMLElement,
  sections: Partial<Record<T, HTMLElement | null>>,
  ids: readonly T[]
): T | null {
  const canScroll = container.scrollHeight > container.clientHeight + 1;
  if (!canScroll) return null;

  const atBottom =
    container.scrollTop + container.clientHeight >= container.scrollHeight - 1;
  if (atBottom) return ids[ids.length - 1] ?? null;

  const containerTop = container.getBoundingClientRect().top;
  let current = ids[0] ?? null;
  for (const id of ids) {
    const element = sections[id];
    if (!element) continue;
    if (element.getBoundingClientRect().top - containerTop <= SPY_OFFSET) {
      current = id;
    }
  }
  return current;
}

/**
 * Scroll-spy over the sections of a scrollable container: reports which
 * section is currently in view, live across scrolling and container
 * resizes. `null` while the container doesn't scroll (everything visible).
 *
 * @typeParam T - Union of the section ids.
 * @param containerRef - Ref to the scrollable element holding the sections.
 * @param sectionRefs - Ref to the section elements, keyed by id.
 * @param ids - The section ids, in document order (a stable reference).
 * @returns The id of the section in view, or `null` when nothing scrolls.
 */
export function useScrollSpy<T extends string>(
  containerRef: RefObject<HTMLElement | null>,
  sectionRefs: RefObject<Partial<Record<T, HTMLElement | null>>>,
  ids: readonly T[]
): T | null {
  const [activeId, setActiveId] = useState<T | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    /** Recomputes the active section from the current scroll geometry. */
    const update = (): void => {
      setActiveId(computeActiveSection(container, sectionRefs.current, ids));
    };

    update();
    container.addEventListener('scroll', update, { passive: true });
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(container);
    return () => {
      container.removeEventListener('scroll', update);
      resizeObserver.disconnect();
    };
  }, [containerRef, sectionRefs, ids]);

  return activeId;
}
