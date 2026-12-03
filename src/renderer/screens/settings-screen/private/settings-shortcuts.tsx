import { Fragment, useEffect, useRef, useState } from 'react';
import type { FC } from 'react';

import { SettingsGroup } from '@renderer/components/shared/settings-group';
import { Button } from '@renderer/components/ui/button';
import { CloseIcon, WarningIcon } from '@renderer/components/ui/icons';
import { Input } from '@renderer/components/ui/input';
import { Kbd } from '@renderer/components/ui/kbd';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { useAppConstants } from '@renderer/shared/app-constants';
import {
  ignoreShortcutEvent,
  shortcutFromEvent,
  shortcutLabels,
} from '@renderer/shared/shortcuts';
import {
  readSetting,
  useSetting,
  writeSetting,
} from '@renderer/state/settings';
import { setShortcutCapture } from '@renderer/state/shortcuts';
import {
  MODIFIER_KEYS,
  SHORTCUT_DEFINITIONS,
  SHORTCUT_GROUPS,
  ShortcutModifier,
  effectiveShortcut,
  isAssignableShortcut,
  shortcutOwner,
} from '@shared/api/shortcuts';
import type {
  ShortcutCommand,
  ShortcutKey,
  ShortcutOverrides,
} from '@shared/api/shortcuts';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

const ORDERED_COMMANDS = Object.keys(SHORTCUT_DEFINITIONS) as ShortcutCommand[];

type ShortcutDisplay = Pick<
  ReturnType<typeof useAppConstants>,
  'isMac' | 'cmdOrControlKeySymbol'
>;

type Capture = {
  command: ShortcutCommand;
  cell: HTMLElement;
  draft: ShortcutKey | null;
  heldCode: string | null;
};

const RESET_LABEL = 'Reset to defaults';

function labels(
  binding: ShortcutKey | null,
  { isMac, cmdOrControlKeySymbol }: ShortcutDisplay
): string[] {
  return binding ? shortcutLabels(binding, isMac, cmdOrControlKeySymbol) : [];
}

function rowText(
  overrides: ShortcutOverrides,
  command: ShortcutCommand,
  display: ShortcutDisplay
): string {
  const binding = labels(
    effectiveShortcut(overrides, command, display.isMac),
    display
  );
  return `${SHORTCUT_DEFINITIONS[command].name} ${binding.length ? binding.join(' + ') : 'Unassigned'}`;
}

/** Commits a valid draft and keeps the saved binding if the edit is incomplete or conflicts. */
function saveCapture({ command, draft }: Capture, isMac: boolean): void {
  const overrides = readSetting('shortcuts');
  if (
    !draft ||
    !isAssignableShortcut(draft) ||
    shortcutOwner(overrides, draft, isMac, command)
  )
    return;
  const next = { ...overrides, [command]: draft };
  const defaultBinding = SHORTCUT_DEFINITIONS[command].defaultKey;
  if (
    draft.key === defaultBinding.key &&
    draft.modifiers === defaultBinding.modifiers
  ) {
    delete next[command];
  }
  writeSetting('shortcuts', next);
}

/** Edits shortcut assignments by capturing key events in the active cell. */
const SettingsShortcuts: FC<SettingsSectionProps> = ({ query }) => {
  const display = useAppConstants();
  const [overrides] = useSetting('shortcuts');
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<Pick<
    Capture,
    'command' | 'draft'
  > | null>(null);
  const capture = useRef<Capture | null>(null);
  const reset = useRef<HTMLDivElement | null>(null);
  const { isMac, isWindows } = display;

  useEffect(() => {
    const finish = (): void => {
      const current = capture.current;
      if (!current) return;
      capture.current = null;
      setShortcutCapture(false);
      setEditing(null);
      saveCapture(current, isMac);
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      const current = capture.current;
      if (!current) return;

      event.preventDefault();
      event.stopPropagation();
      if (event.repeat || ignoreShortcutEvent(event, isWindows, isMac)) return;

      const binding = shortcutFromEvent(event, isMac);
      if (
        binding.key === 'Escape' &&
        binding.modifiers === ShortcutModifier.None
      ) {
        current.draft = null;
        finish();
        return;
      }

      if (MODIFIER_KEYS.has(binding.key)) {
        if (current.heldCode !== null) return;
        current.draft = { key: '', modifiers: binding.modifiers };
      } else {
        if (current.heldCode !== null) return;
        current.heldCode = event.code || event.key;
        current.draft = isAssignableShortcut(binding) ? binding : null;
      }
      setEditing({ command: current.command, draft: current.draft });
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      const current = capture.current;
      if (!current) return;
      event.preventDefault();
      event.stopPropagation();
      if (current.heldCode === (event.code || event.key))
        current.heldCode = null;
      if (
        ignoreShortcutEvent(event, isWindows, isMac) ||
        current.draft?.key ||
        !MODIFIER_KEYS.has(event.key)
      )
        return;
      const { modifiers } = shortcutFromEvent(event, isMac);
      current.draft =
        modifiers === ShortcutModifier.None ? null : { key: '', modifiers };
      setEditing({ command: current.command, draft: current.draft });
    };

    const onPointerDown = (event: PointerEvent): void => {
      const current = capture.current;
      if (!current || !(event.target instanceof Node)) return;
      if (
        !current.cell.contains(event.target) &&
        !reset.current?.contains(event.target)
      ) {
        finish();
      }
    };

    const onFocusIn = (event: FocusEvent): void => {
      const current = capture.current;
      if (!current || !(event.target instanceof Node)) return;
      if (
        !current.cell.contains(event.target) &&
        !reset.current?.contains(event.target)
      ) {
        finish();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('blur', finish);
      const current = capture.current;
      if (current) {
        capture.current = null;
        setShortcutCapture(false);
        saveCapture(current, isMac);
      }
    };
  }, [isMac, isWindows]);

  const start = (command: ShortcutCommand, cell: HTMLElement): void => {
    if (capture.current?.command === command) return;
    if (capture.current) saveCapture(capture.current, isMac);
    capture.current = { command, cell, draft: null, heldCode: null };
    setShortcutCapture(true);
    setEditing({ command, draft: null });
  };

  const clear = (command: ShortcutCommand): void => {
    if (capture.current?.command === command) {
      capture.current = null;
      setShortcutCapture(false);
      setEditing(null);
    }
    writeSetting('shortcuts', { ...readSetting('shortcuts'), [command]: null });
  };

  const resetDefaults = (): void => {
    capture.current = null;
    setShortcutCapture(false);
    setEditing(null);
    writeSetting('shortcuts', {});
  };

  const section = shortcutsSection(overrides, display);
  const needle = filter.trim().toLowerCase();
  const visibleGroups = SHORTCUT_GROUPS.map((group) => ({
    group,
    commands: ORDERED_COMMANDS.filter((command) => {
      if (SHORTCUT_DEFINITIONS[command].group !== group) return false;
      const text = rowText(overrides, command, display);
      return (
        (rowMatches(query, section, group) ||
          rowMatches(query, section, text)) &&
        (group.toLowerCase().includes(needle) ||
          text.toLowerCase().includes(needle))
      );
    }),
  })).filter(({ commands }) => commands.length > 0);

  return (
    <SettingsGroup title={section.label}>
      <div className="flex min-w-[320px] max-w-[530px] items-center gap-2">
        <Input
          size="sm"
          placeholder="Filter commands…"
          value={filter}
          onChange={setFilter}
          className="min-w-0 flex-1"
        />
        <div ref={reset} className="shrink-0">
          <Button size="sm" onClick={resetDefaults}>
            {RESET_LABEL}
          </Button>
        </div>
      </div>
      <div className="h-[400px] min-w-[320px] max-w-[530px] overflow-auto rounded border border-line">
        <table
          aria-label="Keyboard shortcuts"
          className="w-full border-separate border-spacing-0 text-xs"
        >
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky top-0 z-10 w-2/5 border-r border-b border-line bg-panel px-3 py-2 text-left font-semibold"
              >
                Command
              </th>
              <th
                scope="col"
                className="sticky top-0 z-10 border-b border-line bg-panel px-3 py-2 text-left font-semibold"
              >
                Key
              </th>
            </tr>
          </thead>
          {visibleGroups.length === 0 && (
            <tbody>
              <tr>
                <td colSpan={2} className="px-3 py-1 text-ink-soft">
                  No matching commands
                </td>
              </tr>
            </tbody>
          )}
          {visibleGroups.map(({ group, commands }) => (
            <tbody key={group} aria-label={group}>
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={2}
                  className="border-b border-line bg-app px-3 py-1.5 text-left font-semibold text-ink"
                >
                  {group}
                </th>
              </tr>
              {commands.map((command) => {
                const name = SHORTCUT_DEFINITIONS[command].name;
                const active = editing?.command === command;
                const savedBinding = effectiveShortcut(
                  overrides,
                  command,
                  display.isMac
                );
                const binding = active ? editing.draft : savedBinding;
                const keycaps = labels(binding, display);
                const conflict =
                  active && binding?.key
                    ? shortcutOwner(overrides, binding, isMac, command)
                    : undefined;
                const value = keycaps.length
                  ? keycaps.join(' + ')
                  : active
                    ? 'Press a key…'
                    : 'Unassigned';
                return (
                  <tr
                    key={command}
                    className="[&:not(:last-child)>*]:border-b [&>*]:border-line-soft"
                  >
                    <th
                      scope="row"
                      className="border-r px-3 py-1 text-left font-normal text-ink-soft"
                    >
                      {name}
                    </th>
                    <td className="px-3 py-1">
                      <div className="flex min-h-[22px] items-center gap-2">
                        <button
                          type="button"
                          aria-label={`${name}: ${value}${active ? ', listening for a shortcut' : ''}`}
                          aria-pressed={active}
                          aria-invalid={conflict !== undefined}
                          className={`flex flex-1 flex-wrap items-center justify-start gap-1 self-stretch text-left text-xs ${conflict ? 'text-danger' : active ? 'text-ink' : 'text-ink'}`}
                          onClick={(event) =>
                            start(
                              command,
                              event.currentTarget.parentElement ??
                                event.currentTarget
                            )
                          }
                        >
                          {keycaps.length > 0 ? (
                            keycaps.map((label, index) => (
                              <Fragment key={label}>
                                {index > 0 && <span aria-hidden="true">+</span>}
                                <Kbd
                                  className={
                                    conflict ? 'text-danger' : undefined
                                  }
                                >
                                  {label}
                                </Kbd>
                              </Fragment>
                            ))
                          ) : active ? (
                            <span className="italic">{value}</span>
                          ) : (
                            value
                          )}
                        </button>
                        {conflict && (
                          <Tooltip
                            content={
                              <>
                                Key already assigned to{' '}
                                <strong>
                                  {SHORTCUT_DEFINITIONS[conflict].name}
                                </strong>
                              </>
                            }
                          >
                            <span
                              role="img"
                              aria-label={`Key already assigned to ${SHORTCUT_DEFINITIONS[conflict].name}`}
                              className="text-danger"
                            >
                              <WarningIcon size={14} />
                            </span>
                          </Tooltip>
                        )}
                        {savedBinding && (
                          <Tooltip content="Clear shortcut">
                            <Button
                              size="sm"
                              variant="ghost"
                              square
                              ariaLabel={`Clear ${name} shortcut`}
                              onClick={() => clear(command)}
                            >
                              <CloseIcon size={12} />
                            </Button>
                          </Tooltip>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </SettingsGroup>
  );
};

/** The Shortcuts section's fixed registration in the settings index. */
export const SHORTCUTS_SECTION = {
  id: 'shortcuts',
  label: 'Shortcuts',
  rows: [],
  View: SettingsShortcuts,
} as const;

/** Builds the section's search index from its current effective bindings. */
export function shortcutsSection(
  overrides: ShortcutOverrides,
  display: ShortcutDisplay
) {
  return {
    ...SHORTCUTS_SECTION,
    rows: [
      ...SHORTCUT_GROUPS,
      ...ORDERED_COMMANDS.map((command) =>
        rowText(overrides, command, display)
      ),
      RESET_LABEL,
    ],
  } as const;
}
