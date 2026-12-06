import { atom, getDefaultStore } from 'jotai';

const capturingAtom = atom(false);
const store = getDefaultStore();

/** Suspends command dispatch synchronously while a shortcut cell is listening. */
export function setShortcutCapture(capturing: boolean): void {
  store.set(capturingAtom, capturing);
}

/** Reports whether a settings cell currently owns keyboard capture. */
export function isShortcutCaptureActive(): boolean {
  return store.get(capturingAtom);
}

type CueNavigation = (direction: -1 | 1) => void;
let timelineNavigation: CueNavigation | undefined;

/** Registers the mounted Timeline's navigation, including its local pan state. */
export function registerTimelineCueNavigation(
  navigate: CueNavigation
): () => void {
  timelineNavigation = navigate;
  return () => {
    if (timelineNavigation === navigate) timelineNavigation = undefined;
  };
}

export function navigateTimelineCue(direction: -1 | 1): void {
  timelineNavigation?.(direction);
}

type TimelineControls = {
  center: () => void;
  zoomIn?: () => void;
  zoomOut?: () => void;
  cycleCueMoveMode: (direction: -1 | 1) => void;
};

let timelineControls: TimelineControls | undefined;

/** Exposes actions that update the mounted Timeline's local state. */
export function registerTimelineControls(
  controls: TimelineControls
): () => void {
  timelineControls = controls;
  return () => {
    if (timelineControls === controls) timelineControls = undefined;
  };
}

export function centerTimeline(): void {
  timelineControls?.center();
}

export function zoomTimelineIn(): void {
  timelineControls?.zoomIn?.();
}

export function zoomTimelineOut(): void {
  timelineControls?.zoomOut?.();
}

let subtitleSearch: HTMLInputElement | null = null;

export function registerSubtitleSearch(input: HTMLInputElement | null): void {
  subtitleSearch = input;
}

export function focusSubtitleSearch(): void {
  subtitleSearch?.focus();
}

let subtitleFindReplace: (() => void) | undefined;

export function registerSubtitleFindReplace(open: () => void): () => void {
  subtitleFindReplace = open;
  return () => {
    if (subtitleFindReplace === open) subtitleFindReplace = undefined;
  };
}

export function openSubtitleFindReplace(): void {
  subtitleFindReplace?.();
}

export function cycleTimelineCueMoveMode(direction: -1 | 1): void {
  timelineControls?.cycleCueMoveMode(direction);
}
