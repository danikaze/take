import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import { Button } from '@renderer/components/ui/button';

import { Modal } from './index';

const meta = {
  title: 'ui/Modal',
  component: Modal,
} satisfies Meta<typeof Modal>;

export default meta;
type Story = StoryObj<typeof meta>;

const ConfirmExample: FC = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open media…</Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Discard pending job?"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => setOpen(false)}>
              Discard &amp; continue
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-soft">
          Loading a new file resets the workspace.
        </p>
        <p className="mt-1.5 text-sm">
          A pending remux job with <b>2</b> staged changes has not been run and
          will be discarded.
        </p>
      </Modal>
    </>
  );
};

export const Confirmation: Story = {
  args: { open: false, onClose: () => undefined, children: null },
  render: () => <ConfirmExample />,
};
