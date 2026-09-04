import type { Meta, StoryObj } from '@storybook/react-vite';

import { DiscardChangesDialog } from './index';

const meta = {
  title: 'shared/DiscardChangesDialog',
  component: DiscardChangesDialog,
} satisfies Meta<typeof DiscardChangesDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Shared no-op for the action props. */
const noop = (): void => undefined;

export const OpeningAnotherFile: Story = {
  args: {
    open: true,
    action: 'open',
    fileName: 'sample.mkv',
    nextFileName: 'episode-02.mkv',
    hasStagedChanges: true,
    hasUnsavedEdits: false,
    onConfirm: noop,
    onCancel: noop,
  },
};

export const OpeningAnUnknownFile: Story = {
  args: {
    open: true,
    action: 'open',
    fileName: 'sample.mkv',
    hasStagedChanges: false,
    hasUnsavedEdits: true,
    onConfirm: noop,
    onCancel: noop,
  },
};

export const Closing: Story = {
  args: {
    open: true,
    action: 'close',
    fileName: 'sample.mkv',
    hasStagedChanges: true,
    hasUnsavedEdits: true,
    onConfirm: noop,
    onCancel: noop,
  },
};
