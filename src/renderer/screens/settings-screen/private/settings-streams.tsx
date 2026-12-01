import { useCallback, useState } from 'react';
import type { FC } from 'react';
import { useDrag, useDrop } from 'react-dnd';

import {
  LanguagePicker,
  PreferredLanguageFlag,
  languages,
} from '@renderer/components/shared/language-picker';
import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Button } from '@renderer/components/ui/button';
import { Checkbox } from '@renderer/components/ui/checkbox';
import { AddIcon, RemoveIcon } from '@renderer/components/ui/icons';
import { Input } from '@renderer/components/ui/input';
import { ReorderGrip } from '@renderer/components/ui/reorder-grip';
import { Select, type SelectOption } from '@renderer/components/ui/select';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import { useSetting } from '@renderer/state/settings';
import { isStreamTitleMatch, STREAM_TITLE_MATCH_MAX_LENGTH } from '@shared/api';
import type { StreamNamingMode, StreamSizeMode } from '@shared/api';
import { ISO_639_1_LANGUAGE_NAMES } from '@shared/media/stream-languages';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

const PREFERRED_LANGUAGES_ROW = 'Preferred language order';
const STREAM_SIZE_LABEL = 'Show stream size';
const STREAM_SIZE_OPTIONS: SelectOption<StreamSizeMode>[] = [
  { value: 'never', label: 'Never' },
  { value: 'on-click', label: 'On click' },
  { value: 'on-open', label: 'On dialog open' },
  { value: 'always', label: 'Always' },
];
const NAME_STREAMS_LABEL = 'Name streams';
const STREAM_NAMING_OPTIONS: SelectOption<StreamNamingMode>[] = [
  { value: 'add-missing', label: 'Add name when missing' },
  { value: 'remove-canonical', label: 'Remove name when canonical' },
  { value: 'unchanged', label: "Don't change" },
];
const NAME_STREAMS_ROW = [
  NAME_STREAMS_LABEL,
  ...STREAM_NAMING_OPTIONS.map(({ label }) => label),
].join(' ');
const PURGE_STREAMS_ROW = 'Purge streams';
const REMOVE_STREAMS_ROW = 'Remove streams';
const LANGUAGE_ROW = 'take-preferred-language-row';
type PreferredLanguageRowProps = {
  code: string;
  onRemove: (code: string) => void;
  onReorder: (code: string, target: string) => void;
  previous?: string;
  next?: string;
};

const PreferredLanguageRow: FC<PreferredLanguageRowProps> = ({
  code,
  onRemove,
  onReorder,
  previous,
  next,
}) => {
  const name = ISO_639_1_LANGUAGE_NAMES[code] ?? code;
  const [{ dragging }, drag, preview] = useDrag<
    { code: string },
    void,
    { dragging: boolean }
  >({
    type: LANGUAGE_ROW,
    item: { code },
    collect: (monitor) => ({ dragging: monitor.isDragging() }),
  });
  const [{ over }, drop] = useDrop<{ code: string }, void, { over: boolean }>({
    accept: LANGUAGE_ROW,
    canDrop: (item) => item.code !== code,
    drop: (item) => onReorder(item.code, code),
    collect: (monitor) => ({ over: monitor.isOver() && monitor.canDrop() }),
  });

  const connectGrip = useCallback(
    (node: HTMLButtonElement | null) => {
      drag(node);
    },
    [drag]
  );
  const connectRow = useCallback(
    (node: HTMLLIElement | null) => {
      drop(node);
      preview(node);
    },
    [drop, preview]
  );

  return (
    <li
      ref={connectRow}
      data-dragging={dragging || undefined}
      data-over={over || undefined}
      className="flex items-center gap-2 rounded px-1 py-0.5 data-dragging:opacity-50 data-over:bg-accent-soft"
    >
      <ReorderGrip
        label={name}
        gripRef={connectGrip}
        onMove={(direction) => {
          const target = direction === -1 ? previous : next;
          if (target !== undefined) onReorder(code, target);
        }}
      />
      <PreferredLanguageFlag code={code} />
      <span className="flex-1">{name}</span>
      <Button
        ariaLabel={`Remove ${name}`}
        variant="ghost"
        size="sm"
        square
        onClick={() => onRemove(code)}
      >
        <RemoveIcon size={14} />
      </Button>
    </li>
  );
};

const PreferredLanguageOrder: FC = () => {
  const [order, setOrder] = useSetting('preferredLanguageOrder');
  const [pickerOpen, setPickerOpen] = useState(false);
  const available = languages.filter(({ code }) => !order.includes(code));

  function reorder(code: string, target: string): void {
    const from = order.indexOf(code);
    const to = order.indexOf(target);
    if (from < 0 || to < 0 || from === to) return;
    const updated = [...order];
    updated.splice(from, 1);
    updated.splice(to, 0, code);
    setOrder(updated);
  }

  return (
    <SettingsRow
      align="start"
      label={
        <>
          {PREFERRED_LANGUAGES_ROW}{' '}
          <TooltipIcon align="start">
            Organize puts your preferred languages first, in the order shown.
            Audio and subtitle streams are ordered separately.
          </TooltipIcon>
        </>
      }
    >
      <div className="flex w-64 min-w-0 flex-col items-start gap-2 text-xs">
        {order.length > 0 ? (
          <ol
            aria-label={PREFERRED_LANGUAGES_ROW}
            className="w-full rounded-md border border-line p-1"
          >
            {order.map((code, index) => (
              <PreferredLanguageRow
                key={code}
                code={code}
                previous={order[index - 1]}
                next={order[index + 1]}
                onReorder={reorder}
                onRemove={(removed) =>
                  setOrder(order.filter((language) => language !== removed))
                }
              />
            ))}
          </ol>
        ) : (
          <p className="text-ink-soft">Add a language to enable Organize.</p>
        )}
        <Button
          size="sm"
          disabled={available.length === 0}
          onClick={() => setPickerOpen(true)}
        >
          <AddIcon size={14} />
          Add language…
        </Button>
      </div>

      {pickerOpen && (
        <LanguagePicker
          title="Add language"
          excluded={order}
          onClose={() => setPickerOpen(false)}
          onSelect={(code) => {
            setOrder([...order, code]);
            setPickerOpen(false);
          }}
        />
      )}
    </SettingsRow>
  );
};

const RemoveStreamTitles: FC = () => {
  const [matches, setMatches] = useSetting('organizeRemoveTitleMatches');
  const [draft, setDraft] = useState('');
  const match = draft.trim();
  const canAdd =
    isStreamTitleMatch(match) &&
    !matches.some((text) => text.toLowerCase() === match.toLowerCase());

  return (
    <SettingsRow
      align="start"
      label={
        <>
          {REMOVE_STREAMS_ROW}{' '}
          <TooltipIcon align="start">
            Organize stages a stream for removal when its title contains any
            text in this list, ignoring case. This also applies to preferred
            languages. For example, latino matches Latinoamerica.
          </TooltipIcon>
        </>
      }
    >
      <div className="flex w-64 min-w-0 flex-col gap-2 text-xs">
        {matches.length > 0 && (
          <ul
            aria-label="Stream title matches"
            className="rounded-md border border-line p-1"
          >
            {matches.map((text) => (
              <li
                key={text}
                className="flex items-center gap-2 rounded px-1 py-0.5"
              >
                <span className="min-w-0 flex-1 truncate" title={text}>
                  {text}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  square
                  ariaLabel={`Remove title match ${text}`}
                  onClick={() =>
                    setMatches(matches.filter((entry) => entry !== text))
                  }
                >
                  <RemoveIcon size={14} />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canAdd) return;
            setMatches([...matches, match]);
            setDraft('');
          }}
        >
          <label className="min-w-0 flex-1">
            <span className="sr-only">Stream title match</span>
            <Input
              className="w-full"
              size="sm"
              maxLength={STREAM_TITLE_MATCH_MAX_LENGTH}
              placeholder="Text to match…"
              value={draft}
              onChange={setDraft}
            />
          </label>
          <Button type="submit" size="sm" disabled={!canAdd}>
            <AddIcon size={14} />
            Add
          </Button>
        </form>
      </div>
    </SettingsRow>
  );
};

const SettingsStreams: FC<SettingsSectionProps> = ({ query }) => {
  const [streamSizeMode, setStreamSizeMode] = useSetting('streamSizeMode');
  const [nameStreams, setNameStreams] = useSetting('organizeNameStreams');
  const [removeAudio, setRemoveAudio] = useSetting(
    'organizeRemoveUnmatchedAudio'
  );
  const [removeSubtitles, setRemoveSubtitles] = useSetting(
    'organizeRemoveUnmatchedSubtitles'
  );

  return (
    <SettingsGroup title="Streams">
      {rowMatches(query, STREAMS_SECTION, STREAM_SIZE_LABEL) && (
        <SettingsRow
          label={
            <>
              {STREAM_SIZE_LABEL}{' '}
              <TooltipIcon align="start">
                Measuring stream sizes reads the whole media file. Always starts
                measuring as soon as a file opens.
              </TooltipIcon>
            </>
          }
        >
          <Select
            aria-label={STREAM_SIZE_LABEL}
            options={STREAM_SIZE_OPTIONS}
            value={streamSizeMode}
            onChange={setStreamSizeMode}
            size="sm"
          />
        </SettingsRow>
      )}
      {rowMatches(query, STREAMS_SECTION, PREFERRED_LANGUAGES_ROW) && (
        <PreferredLanguageOrder />
      )}
      {rowMatches(query, STREAMS_SECTION, NAME_STREAMS_ROW) && (
        <SettingsRow
          label={
            <>
              {NAME_STREAMS_LABEL}{' '}
              <TooltipIcon align="start">
                Choose how Organize handles titles that match the canonical
                language name, such as English.
              </TooltipIcon>
            </>
          }
        >
          <Select
            aria-label={NAME_STREAMS_LABEL}
            options={STREAM_NAMING_OPTIONS}
            value={nameStreams}
            onChange={setNameStreams}
            size="sm"
          />
        </SettingsRow>
      )}
      {rowMatches(query, STREAMS_SECTION, PURGE_STREAMS_ROW) && (
        <SettingsRow
          label={
            <>
              {PURGE_STREAMS_ROW}{' '}
              <TooltipIcon align="start">
                Organize stages streams of the checked types for removal when
                their language is outside the preferred list. Streams with an
                unknown language are kept by this option.
              </TooltipIcon>
            </>
          }
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Checkbox
              label="Audio streams"
              checked={removeAudio}
              onChange={setRemoveAudio}
            />
            <Checkbox
              label="Subtitle streams"
              checked={removeSubtitles}
              onChange={setRemoveSubtitles}
            />
          </div>
        </SettingsRow>
      )}
      {rowMatches(query, STREAMS_SECTION, REMOVE_STREAMS_ROW) && (
        <RemoveStreamTitles />
      )}
    </SettingsGroup>
  );
};

export const STREAMS_SECTION = {
  id: 'streams',
  label: 'Streams',
  rows: [
    STREAM_SIZE_LABEL,
    PREFERRED_LANGUAGES_ROW,
    NAME_STREAMS_ROW,
    PURGE_STREAMS_ROW,
    REMOVE_STREAMS_ROW,
  ],
  alsoMatches: ['organize'],
  View: SettingsStreams,
} as const;
