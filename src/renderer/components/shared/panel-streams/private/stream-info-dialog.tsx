import { isValidElement, useState, type FC } from 'react';

import {
  LanguagePicker,
  languages,
  multipleLanguages,
  PreferredLanguageFlag,
} from '@renderer/components/shared/language-picker';
import { Button } from '@renderer/components/ui/button';
import { Dialog } from '@renderer/components/ui/dialog';
import {
  AttachmentStreamIcon,
  AudioStreamIcon,
  LanguageFlag,
  SubtitleStreamIcon,
  VideoStreamIcon,
} from '@renderer/components/ui/icons';
import { Input } from '@renderer/components/ui/input';
import { Tooltip } from '@renderer/components/ui/tooltip';
import type { StreamMetadataEdit } from '@shared/jobs';
import {
  streamFlagOptions,
  type EditableFlag,
  type FlagChanges,
  subtitleCodecKind,
  type StreamDescriptor,
} from '@shared/media';
import { STREAM_LANGUAGE_TAGS } from '@shared/media/stream-languages';
import type { Bytes } from '@shared/types';
import {
  formatBitrate,
  formatCodec,
  formatFileSize,
  formatFrameRate,
  formatResolution,
  formatSampleRate,
  formatTimecode,
} from '@shared/utils/format';

type Detail = readonly [label: string, value: unknown];

const FLAG_INFO: Record<EditableFlag, [label: string, hint: string]> = {
  default: [
    'Default',
    'Suggest this track for automatic selection. Multiple tracks can be defaults.',
  ],
  forced: [
    'Forced',
    'Show essential subtitles even when regular subtitles are off.',
  ],
  original: ['Original', 'This track is in the original language of the work.'],
  dub: ['Dubbed', 'This track contains a dubbed translation.'],
  comment: ['Commentary', 'This track provides commentary on the work.'],
  hearing_impaired: [
    'Hearing impaired',
    'This track is designed for deaf or hard-of-hearing viewers.',
  ],
  visual_impaired: [
    'Visually impaired',
    'This audio track describes visual details for blind or low-vision viewers.',
  ],
  clean_effects: [
    'Clean effects',
    'This track contains music and effects without dialogue.',
  ],
  captions: ['Captions', 'This track transcribes dialogue and other sounds.'],
  descriptions: [
    'Descriptions',
    'This track describes visual content in text.',
  ],
};

const STREAM_TYPES = {
  video: { label: 'Video', Icon: VideoStreamIcon },
  audio: { label: 'Audio', Icon: AudioStreamIcon },
  subtitle: { label: 'Subtitle', Icon: SubtitleStreamIcon },
  attachment: { label: 'Attachment', Icon: AttachmentStreamIcon },
} as const;

function probeTag(
  probe: StreamDescriptor['probeDetails'],
  name: string
): unknown {
  const tags = probe?.tags;
  if (tags && typeof tags === 'object') {
    return Object.entries(tags).find(
      ([key]) => key.toLowerCase() === name
    )?.[1];
  }
  return undefined;
}

function duration(probe: StreamDescriptor['probeDetails']): string | undefined {
  const seconds = Number(probe?.duration);
  if (Number.isFinite(seconds) && seconds >= 0)
    return formatTimecode(seconds * 1000);
  const tag = probeTag(probe, 'duration');
  if (typeof tag === 'string') {
    const match = /^(\d+):([0-5]\d):([0-5]\d(?:\.\d+)?)$/.exec(tag);
    if (match) {
      return formatTimecode(
        (Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])) *
          1000
      );
    }
  }
  return undefined;
}

function typeDetails(stream: StreamDescriptor): readonly Detail[] {
  const probe = stream.probeDetails;
  switch (stream.type) {
    case 'video':
      return [
        [
          'Resolution',
          formatResolution(
            stream.width && stream.height
              ? [stream.width, stream.height]
              : undefined
          ),
        ],
        ['Frame rate', formatFrameRate(stream.frameRate)],
        ['Display aspect ratio', probe?.display_aspect_ratio],
        ['Sample aspect ratio', probe?.sample_aspect_ratio],
        ['Pixel format', probe?.pix_fmt],
        ['Color range', probe?.color_range],
        ['Color space', probe?.color_space],
        ['Color primaries', probe?.color_primaries],
        ['Transfer characteristics', probe?.color_transfer],
        ['Field order', probe?.field_order],
      ];
    case 'audio':
      return [
        ['Channels', stream.channels],
        ['Channel layout', stream.channelLayout],
        ['Sample rate', formatSampleRate(stream.sampleRate)],
        ['Sample format', probe?.sample_fmt],
        [
          'Bits per sample',
          probe?.bits_per_raw_sample || probe?.bits_per_sample || undefined,
        ],
      ];
    case 'subtitle': {
      const kind = subtitleCodecKind(stream.codec);
      return [
        [
          'Format',
          kind === 'text' ? 'Text' : kind === 'bitmap' ? 'Bitmap' : 'Unknown',
        ],
        ['Cues', stream.cueCount],
        ['Canvas width', probe?.width || undefined],
        ['Canvas height', probe?.height || undefined],
      ];
    }
    case 'attachment':
      return [
        ['File name', stream.fileName],
        ['MIME type', stream.mimeType],
        ['Width', probe?.width || undefined],
        ['Height', probe?.height || undefined],
      ];
  }
}

function seconds(value: unknown): string | undefined {
  return (typeof value === 'number' || typeof value === 'string') &&
    value !== '' &&
    Number.isFinite(Number(value))
    ? `${value} s`
    : undefined;
}

const DetailRows: FC<{ rows: readonly Detail[] }> = ({ rows }) => {
  const details = rows.map(([label, value]) => {
    const hasText =
      typeof value === 'string' && value !== '' && value !== 'N/A';
    if (!hasText && typeof value !== 'number' && !isValidElement(value)) {
      return null;
    }
    return (
      <div key={label} className="contents">
        <dt className="wrap-anywhere text-ink-soft">{label}</dt>
        <dd className="wrap-anywhere">{value}</dd>
      </div>
    );
  });
  return (
    <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-1 text-xs">
      {details}
    </dl>
  );
};

/** Displays the app's stream details alongside the original probe output. */
export const StreamInfoDialog: FC<{
  stream: StreamDescriptor;
  outputExtension: string;
  size?: Bytes;
  showSize: boolean;
  loadingSize?: boolean;
  onMeasureSize?: () => void;
  stagedAddition?: boolean;
  totalBitrate?: number;
  preferredLanguages?: readonly string[];
  onSave?: (edit: Omit<StreamMetadataEdit, 'target'>) => Promise<void>;
  onClose: () => void;
}> = ({
  stream,
  outputExtension,
  size,
  showSize,
  loadingSize,
  onMeasureSize,
  stagedAddition,
  totalBitrate,
  preferredLanguages,
  onSave,
  onClose,
}) => {
  const { label, Icon } = STREAM_TYPES[stream.type];
  const [language, setLanguage] = useState(stream.language ?? '');
  const [title, setTitle] = useState(stream.title ?? '');
  const [flagChanges, setFlagChanges] = useState<FlagChanges>({});
  const { flags, exclusive, autoDefault, aliases } = streamFlagOptions(
    outputExtension,
    stream
  );
  function initialFlag(flag: EditableFlag): boolean {
    const alias = aliases?.[flag];
    return !!stream.flags?.some((name) => name === flag || name === alias);
  }
  function isChecked(flag: EditableFlag): boolean {
    return flagChanges[flag] ?? initialFlag(flag);
  }
  function toggleFlag(flag: EditableFlag, checked: boolean): void {
    const next = { ...flagChanges };
    const alias = aliases?.[flag];
    for (const key of alias ? [flag, alias] : [flag]) {
      if (checked === initialFlag(flag)) delete next[key];
      else next[key] = checked;
    }
    setFlagChanges(next);
  }
  const changedFlags = Object.keys(flagChanges).length > 0;
  const [pickingLanguage, setPickingLanguage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const hasTagFields = stream.type !== 'attachment';
  const isMultiple = language === multipleLanguages.code;
  const languageOption = isMultiple
    ? multipleLanguages
    : languages.find(
        ({ code }) =>
          code === language || STREAM_LANGUAGE_TAGS[code] === language
      );
  const changedLanguage = language !== (stream.language ?? '');
  const changedTitle = title !== (stream.title ?? '');
  async function save(): Promise<void> {
    if (
      !onSave ||
      saving ||
      (!changedLanguage && !changedTitle && !changedFlags)
    )
      return;
    setSaving(true);
    setSaveFailed(false);
    try {
      await onSave({
        ...(changedLanguage ? { language } : {}),
        ...(changedFlags ? { flagChanges } : {}),
        ...(changedTitle ? { title } : {}),
      });
      onClose();
    } catch {
      setSaveFailed(true);
      setSaving(false);
    }
  }

  const probe = stream.probeDetails;
  const bitrate = stream.type === 'audio' ? stream.bitrate : undefined;
  const reportedBitrate = Number(probe?.bit_rate ?? probeTag(probe, 'bps'));
  const streamBitrate = formatBitrate(
    bitrate ?? (reportedBitrate > 0 ? reportedBitrate : undefined)
  );
  const formattedSize = formatFileSize(size, 'GB');
  let sizeDetail = formattedSize || 'Unavailable';
  if (loadingSize) {
    sizeDetail = formattedSize
      ? `${formattedSize} counted so far`
      : 'Calculating…';
  }

  const sizeValue =
    !formattedSize && !loadingSize && onMeasureSize ? (
      <button
        type="button"
        className="cursor-pointer rounded-sm text-accent underline underline-offset-2 outline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        onClick={onMeasureSize}
      >
        Calculate size
      </button>
    ) : (
      sizeDetail
    );
  const sizeLabel = stagedAddition ? 'Source file size' : 'Size';
  const streamDuration = duration(probe);
  const timingDetails: readonly Detail[] =
    stream.type === 'video'
      ? [
          ['Length', streamDuration ?? 'Unavailable'],
          ['Data rate', streamBitrate || 'Unavailable'],
          ['Total bitrate', formatBitrate(totalBitrate) || 'Unavailable'],
        ]
      : [
          ['Duration', streamDuration],
          ['Bit rate', streamBitrate],
        ];
  const details: readonly Detail[] = [
    ['Codec', formatCodec(stream.codec)],
    ['Codec full name', probe?.codec_long_name],
    [sizeLabel, showSize ? sizeValue : undefined],
    ['Profile', probe?.profile],
    ['Title', hasTagFields ? undefined : stream.title],
    ['Language', hasTagFields ? undefined : stream.language],
    ['Start time', seconds(probe?.start_time)],
    ...timingDetails,
  ];
  const languageLabel = languageOption
    ? `${languageOption.name} (${language})`
    : language || 'None';
  const languageFlag = languageOption ? (
    <PreferredLanguageFlag code={languageOption.code} />
  ) : (
    <LanguageFlag code={language} />
  );
  function selectLanguage(code: string): void {
    const tag =
      code === multipleLanguages.code
        ? code
        : (STREAM_LANGUAGE_TAGS[code] ?? '');
    setLanguage(tag);
    setPickingLanguage(false);
  }

  return (
    <Dialog
      open
      title={
        <span className="flex items-center gap-2">
          <Icon size={16} />
          {`${label} stream #${stream.index}`}
        </span>
      }
      size="lg"
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-2 select-text">
        <DetailRows rows={details} />
        {hasTagFields && (
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-x-4 gap-y-2 text-xs">
            <span className="text-ink-soft">Language</span>
            <Button
              size="sm"
              className="justify-start"
              disabled={!onSave || saving}
              ariaLabel={`Language: ${languageOption?.name ?? (language || 'None')}`}
              onClick={() => setPickingLanguage(true)}
            >
              {!isMultiple && languageFlag}
              <span className="truncate">{languageLabel}</span>
            </Button>
            <label className="contents">
              <span className="text-ink-soft">Title</span>
              <Input
                value={title}
                onChange={setTitle}
                size="sm"
                disabled={!onSave || saving}
              />
            </label>
            {flags.length > 0 && (
              <>
                <span className="self-start pt-1 text-ink-soft">Flags</span>
                <div
                  role="group"
                  aria-label="Flags"
                  className="flex flex-col items-start"
                >
                  {flags.map((flag) => {
                    const [name, hint] = FLAG_INFO[flag];
                    const checked = isChecked(flag);
                    const conflict =
                      !checked && exclusive?.includes(flag)
                        ? exclusive.find(isChecked)
                        : undefined;
                    const alias = aliases?.[flag];
                    let content = alias
                      ? `${hint} MP4 stores this together with ${FLAG_INFO[alias][0]}.`
                      : hint;
                    if (conflict)
                      content = `Clear ${FLAG_INFO[conflict][0]} before selecting ${name} for this format.`;
                    else if (flag === 'default' && autoDefault)
                      content =
                        'If no track of this type is marked Default, this format selects the first one.';
                    return (
                      <Tooltip
                        key={flag}
                        content={content}
                        focusable={!!conflict}
                      >
                        <label className="flex cursor-pointer items-center gap-2 py-1 has-disabled:cursor-default has-disabled:opacity-60">
                          <input
                            type="checkbox"
                            disabled={!onSave || saving || !!conflict}
                            checked={checked}
                            onChange={(event) =>
                              toggleFlag(flag, event.target.checked)
                            }
                          />
                          {name}
                        </label>
                      </Tooltip>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
        <DetailRows rows={typeDetails(stream)} />
        {probe && (
          <details className="border-t border-line pt-3 text-xs">
            <summary className="cursor-pointer">Full ffprobe metadata</summary>
            <pre className="mt-2 wrap-anywhere whitespace-pre-wrap text-ink-soft">
              {JSON.stringify(probe, null, 2)}
            </pre>
          </details>
        )}
      </div>
      {hasTagFields && onSave && (
        <div className="mt-4 flex items-center justify-end gap-2">
          {saveFailed && (
            <p role="alert" className="mr-auto text-xs text-danger">
              Could not stage metadata changes.
            </p>
          )}
          <Button disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={
              saving || (!changedLanguage && !changedTitle && !changedFlags)
            }
            onClick={() => void save()}
          >
            Stage changes
          </Button>
        </div>
      )}
      {pickingLanguage && (
        <LanguagePicker
          title="Select language"
          currentCode={languageOption?.code ?? language}
          allowMultiple
          preferredCodes={preferredLanguages}
          onClose={() => setPickingLanguage(false)}
          onSelect={selectLanguage}
        />
      )}
    </Dialog>
  );
};
