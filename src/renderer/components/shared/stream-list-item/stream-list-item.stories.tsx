import type { Meta, StoryObj } from '@storybook/react-vite';

import { StreamListItem } from './index';

const meta = {
  title: 'shared/StreamListItem',
  component: StreamListItem,
} satisfies Meta<typeof StreamListItem>;

export default meta;
type Story = StoryObj<typeof meta>;

const noop = (): void => undefined;
const actions = {
  onSelect: noop,
  onEdit: noop,
  onExtract: noop,
  onRemove: noop,
};

export const Default: Story = {
  args: {
    stream: {
      index: 1,
      type: 'audio',
      codec: 'aac',
      language: 'jpn',
      title: 'Japanese 5.1',
      channelLayout: '5.1',
      sampleRate: 48000,
      bitrate: 320000,
      flags: ['default'],
    },
    ...actions,
  },
};

export const States: Story = {
  args: Default.args,
  render: () => (
    <div className="max-w-xl border border-line bg-panel">
      <StreamListItem
        stream={{
          index: 0,
          type: 'video',
          codec: 'h264',
          title: 'Main video',
          width: 1920,
          height: 1080,
          frameRate: 23.976,
          flags: ['default'],
        }}
        {...actions}
      />
      <StreamListItem
        stream={{
          index: 3,
          type: 'subtitle',
          codec: 'ass',
          language: 'jpn',
          title: 'Japanese (full)',
          cueCount: 512,
        }}
        selected
        {...actions}
      />
      <StreamListItem
        stream={{
          index: 4,
          type: 'subtitle',
          codec: 'srt',
          language: 'eng',
          title: 'English (forced)',
          cueCount: 87,
          flags: ['forced'],
        }}
        staged="added"
        {...actions}
      />
      <StreamListItem
        stream={{
          index: 2,
          type: 'audio',
          codec: 'ac3',
          language: 'eng',
          title: 'English stereo',
          channelLayout: '2.0',
          sampleRate: 48000,
          bitrate: 192000,
        }}
        staged="removed"
        {...actions}
      />
      <StreamListItem
        stream={{
          index: 5,
          type: 'attachment',
          codec: 'ttf',
          fileName: 'OpenSans-Bold.ttf',
          mimeType: 'application/x-truetype-font',
          readonly: true,
        }}
      />
    </div>
  ),
};

/** A bitmap subtitle stream: the extract action is disabled, its tooltip says why. */
export const ExtractBlocked: Story = {
  args: {
    stream: {
      index: 5,
      type: 'subtitle',
      codec: 'hdmv_pgs_subtitle',
      language: 'eng',
      title: 'English (signs)',
      flags: ['forced'],
    },
    selected: true,
    extractBlocked: 'not-text-subtitle',
    ...actions,
  },
};
