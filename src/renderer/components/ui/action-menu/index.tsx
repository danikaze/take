import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import type { FC, MouseEventHandler, ReactNode } from 'react';

/** Props for a toolbar overflow menu. */
export type ActionMenuProps = {
  label: string;
  items: ReadonlyArray<ActionMenuItem>;
};

export type ActionMenuItem = {
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  onClick: MouseEventHandler<HTMLButtonElement>;
};

/** A compact overflow menu for toolbar actions. */
export const ActionMenu: FC<ActionMenuProps> = ({ label, items }) => (
  <Menu>
    <MenuButton
      aria-label={label}
      className="inline-flex size-[23px] shrink-0 items-center justify-center rounded-md border border-line bg-panel text-ink focus:outline-none data-focus:ring-2 data-focus:ring-accent/50 data-hover:border-ink-soft"
    >
      <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="3" r="1.25" fill="currentColor" />
        <circle cx="8" cy="8" r="1.25" fill="currentColor" />
        <circle cx="8" cy="13" r="1.25" fill="currentColor" />
      </svg>
    </MenuButton>
    <MenuItems
      anchor="bottom end"
      className="z-50 w-max rounded-md border border-line bg-panel p-1 shadow-lg [--anchor-gap:4px] focus:outline-none"
    >
      {items.map(({ label, icon, disabled, onClick }) => (
        <MenuItem key={label} disabled={disabled}>
          <button
            type="button"
            disabled={disabled}
            onClick={onClick}
            className="flex w-full cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-sm whitespace-nowrap text-ink data-focus:bg-accent-soft data-disabled:cursor-not-allowed data-disabled:opacity-40"
          >
            {icon}
            {label}
          </button>
        </MenuItem>
      ))}
    </MenuItems>
  </Menu>
);
