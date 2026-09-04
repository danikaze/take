import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Code } from '@renderer/components/ui/code';

import { Dialog, type DialogSize } from './index';
import { useDialog } from './private/use-dialog';

const meta = {
  title: 'ui/Dialog',
  component: Dialog,
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const ConfirmExample: FC = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open media…</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Discard pending job?"
        actions={[
          { label: 'Cancel', onClick: ({ close }) => close() },
          {
            label: 'Discard & continue',
            onClick: ({ close }) => close(),
            type: 'danger',
          },
        ]}
      >
        <p className="text-sm text-ink-soft">
          Loading a new file resets the workspace.
        </p>
        <p className="mt-1.5 text-sm">
          A pending remux job with <b>2</b> staged changes has not been run and
          will be discarded.
        </p>
      </Dialog>
    </>
  );
};

export const Confirmation: Story = {
  args: { open: false, onClose: () => undefined, children: null },
  render: () => <ConfirmExample />,
};

const HookExample: FC = () => {
  const { show, Dialog: DiscardDialog } = useDialog({
    title: 'Discard pending job?',
    actions: [
      { label: 'Cancel', onClick: ({ close }) => close() },
      {
        label: 'Discard & continue',
        onClick: ({ close }) => close(),
        type: 'danger',
      },
    ],
    children: (
      <p className="text-sm text-ink-soft">
        Loading a new file resets the workspace.
      </p>
    ),
  });

  return (
    <>
      <Button onClick={show}>Open media…</Button>
      <DiscardDialog />
    </>
  );
};

export const ViaHook: Story = {
  args: { open: false, onClose: () => undefined, children: null },
  render: () => <HookExample />,
};

const HookWithOnCloseExample: FC = () => {
  const [closeCount, setCloseCount] = useState(0);
  const { show, Dialog: PlaybackErrorDialog } = useDialog({
    title: 'Playback error',
    onClose: () => setCloseCount((count) => count + 1),
    children: (
      <p className="text-sm text-ink-soft">
        <Code>onClose</Code> runs no matter how this dismisses — Escape, a
        backdrop click, the <Code>X</Code>, or <b>OK</b> below — unlike an
        action's own <Code>onClick</Code>, which only fires for that action.
      </p>
    ),
    actions: [{ label: 'OK', onClick: ({ close }) => close() }],
  });

  return (
    <>
      <Button onClick={show}>Simulate a playback error</Button>
      <p className="mt-2 text-sm text-ink-soft">
        Dismissed <b>{closeCount}</b> time{closeCount === 1 ? '' : 's'}.
      </p>
      <PlaybackErrorDialog />
    </>
  );
};

export const ViaHookWithOnClose: Story = {
  args: { open: false, onClose: () => undefined, children: null },
  render: () => <HookWithOnCloseExample />,
};

const ActionVariantsExample: FC = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Show action styles</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Action styles"
        actions={[
          { label: 'Ghost', onClick: ({ close }) => close(), type: 'ghost' },
          { label: 'Secondary', onClick: ({ close }) => close() },
          {
            label: 'Primary',
            onClick: ({ close }) => close(),
            type: 'primary',
          },
          {
            label: 'Danger',
            onClick: ({ close }) => close(),
            type: 'danger',
          },
        ]}
      >
        <p className="text-sm text-ink-soft">
          Each action&apos;s <Code>type</Code> maps directly to a{' '}
          <Code>ui/button</Code> variant — omit it for the default (
          <Code>secondary</Code>).
        </p>
      </Dialog>
    </>
  );
};

export const ActionVariants: Story = {
  args: { open: false, onClose: () => undefined, children: null },
  render: () => <ActionVariantsExample />,
};

const WithoutCloseButtonExample: FC = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Show blocking alert</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="ffmpeg not configured"
        hideCloseButton
        actions={[
          {
            label: 'Set up ffmpeg',
            onClick: ({ close }) => close(),
            type: 'primary',
          },
        ]}
      >
        <p className="text-sm text-ink-soft">
          No top-right close button — for a dialog the user should resolve
          through an explicit action rather than dismiss offhand (Escape and
          backdrop click still work, since <Code>onClose</Code> is separate from{' '}
          <Code>hideCloseButton</Code>).
        </p>
      </Dialog>
    </>
  );
};

export const WithoutCloseButton: Story = {
  args: { open: false, onClose: () => undefined, children: null },
  render: () => <WithoutCloseButtonExample />,
};

const SizesExample: FC = () => {
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<DialogSize>('sm');

  const openSized = (nextSize: DialogSize): (() => void) => {
    return () => {
      setSize(nextSize);
      setOpen(true);
    };
  };

  return (
    <>
      <div className="flex gap-2">
        <Button onClick={openSized('sm')}>Open small</Button>
        <Button onClick={openSized('lg')}>Open large</Button>
      </div>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Size: ${size}`}
        size={size}
        actions={[{ label: 'Close', onClick: ({ close }) => close() }]}
      >
        <p className="text-sm text-ink-soft">
          The <Code>size</Code> prop switches between <Code>sm</Code>,{' '}
          <Code>md</Code> (default), and <Code>lg</Code> width presets.
        </p>
      </Dialog>
    </>
  );
};

export const Sizes: Story = {
  args: { open: false, onClose: () => undefined, children: null },
  render: () => <SizesExample />,
};
