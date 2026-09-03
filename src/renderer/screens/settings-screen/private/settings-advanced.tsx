import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Select } from '@renderer/components/ui/select';
import type { SelectOption } from '@renderer/components/ui/select';
import { useSetting } from '@renderer/state/settings';

import { rowMatches } from './settings-section';
import type { SettingsSectionProps } from './settings-section';

/** The selectable job-parallelism levels (mapped back to a number on write). */
const MAX_PARALLEL_JOBS_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: '1', label: '1 (queue everything)' },
  { value: '2', label: '2' },
  { value: '4', label: '4' },
];

/** Displayed text of the parallelism row. */
const MAX_PARALLEL_JOBS_ROW = 'Max parallel jobs';

/**
 * The Advanced settings group: the job queue's parallelism cap (consumed by
 * the runner once real jobs land — see AGENTS.md "Roadmap" step 5).
 *
 * @param props - {@link SettingsSectionProps}.
 * @returns The rendered group.
 */
export const SettingsAdvanced: FC<SettingsSectionProps> = ({ query }) => {
  const [maxParallelJobs, setMaxParallelJobs] = useSetting('maxParallelJobs');

  return (
    <SettingsGroup title="Advanced">
      {rowMatches(query, ADVANCED_SECTION, MAX_PARALLEL_JOBS_ROW) && (
        <SettingsRow label="Max parallel jobs">
          <Select
            size="sm"
            value={String(maxParallelJobs)}
            onChange={(value) => setMaxParallelJobs(Number(value))}
            options={MAX_PARALLEL_JOBS_OPTIONS}
          />
        </SettingsRow>
      )}
    </SettingsGroup>
  );
};

/** The Advanced section's registration (see `settings-section.ts`). */
export const ADVANCED_SECTION = {
  id: 'advanced',
  label: 'Advanced',
  rows: [MAX_PARALLEL_JOBS_ROW],
  alsoMatches: ['concurrency', 'queue', 'performance'],
  View: SettingsAdvanced,
} as const;
