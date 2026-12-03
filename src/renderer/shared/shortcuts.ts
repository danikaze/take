import {
  ShortcutModifier,
  isPhysicalShortcutCode,
} from '@shared/api/shortcuts';
import type { ShortcutKey } from '@shared/api/shortcuts';

type KeyboardLayoutMap = { get(code: string): string | undefined };
type KeyboardLayoutReader = EventTarget & {
  getLayoutMap(): Promise<KeyboardLayoutMap>;
};

let keyboardLayout: KeyboardLayoutMap | undefined;

/** Reads the unmodified key labels and refreshes them when the OS layout changes. */
export function trackShortcutKeyboardLayout(): () => void {
  const { keyboard } = navigator as Navigator & {
    keyboard?: KeyboardLayoutReader;
  };
  if (!keyboard?.getLayoutMap) return () => {};

  let request = 0;
  const refresh = (): void => {
    const current = ++request;
    void keyboard.getLayoutMap().then(
      (layout) => {
        if (current === request) keyboardLayout = layout;
      },
      () => {
        if (current === request) keyboardLayout = undefined;
      }
    );
  };
  refresh();
  keyboard.addEventListener?.('layoutchange', refresh);
  window.addEventListener('focus', refresh);
  return () => {
    request += 1;
    keyboardLayout = undefined;
    keyboard.removeEventListener?.('layoutchange', refresh);
    window.removeEventListener('focus', refresh);
  };
}

/** Normalizes the key separately from its modifiers. */
export function shortcutFromEvent(
  event: KeyboardEvent,
  isMac: boolean,
  useBaseKey = true
): ShortcutKey {
  const code =
    event.shiftKey &&
    Array.from(event.key).length === 1 &&
    isPhysicalShortcutCode(event.code)
      ? event.code
      : undefined;
  const key =
    useBaseKey && code ? keyboardLayout?.get(code) || event.key : event.key;
  return {
    ...(code ? { code } : {}),
    key:
      key === ' '
        ? 'Space'
        : Array.from(key).length === 1
          ? key.toUpperCase()
          : key,
    modifiers:
      ((isMac ? event.metaKey : event.ctrlKey)
        ? ShortcutModifier.CommandOrCtrl
        : ShortcutModifier.None) |
      (event.altKey ? ShortcutModifier.Alt : ShortcutModifier.None) |
      (event.shiftKey ? ShortcutModifier.Shift : ShortcutModifier.None) |
      (!isMac && event.metaKey ? ShortcutModifier.Meta : ShortcutModifier.None),
  };
}

/** Identifies keyboard events without a usable logical key. */
export function ignoreShortcutEvent(
  event: KeyboardEvent,
  isWindows: boolean,
  isMac: boolean
): boolean {
  return (
    event.isComposing ||
    event.getModifierState('AltGraph') ||
    (isMac && event.ctrlKey) ||
    ['Unidentified', 'Dead', 'Process'].includes(event.key) ||
    (isWindows && (event.metaKey || event.key === 'Meta' || event.key === 'OS'))
  );
}

const KEY_LABELS: Readonly<Record<string, string>> = {
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  Escape: 'Esc',
};

/** Formats modifier keycaps in display order, followed by the main key. */
export function shortcutLabels(
  { key, modifiers }: ShortcutKey,
  isMac: boolean,
  commandLabel: string
): string[] {
  const labels: string[] = [];
  if (modifiers & ShortcutModifier.CommandOrCtrl) labels.push(commandLabel);
  if (modifiers & ShortcutModifier.Alt) labels.push(isMac ? 'Option' : 'Alt');
  if (modifiers & ShortcutModifier.Shift) labels.push('Shift');
  if (modifiers & ShortcutModifier.Meta) labels.push('Super');
  if (key)
    labels.push(
      (Object.hasOwn(KEY_LABELS, key) ? KEY_LABELS[key] : undefined) ?? key
    );
  return labels;
}
