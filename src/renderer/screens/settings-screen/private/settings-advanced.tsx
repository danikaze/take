import type { FC } from 'react';

import {
  SettingsGroup,
  SettingsRow,
} from '@renderer/components/shared/settings-group';
import { Select } from '@renderer/components/ui/select';
import type { SelectOption } from '@renderer/components/ui/select';
import { useSetting } from '@renderer/state/settings';

/** The selectable job-parallelism levels (mapped back to a number on write). */
const MAX_PARALLEL_JOBS_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: '1', label: '1 (queue everything)' },
  { value: '2', label: '2' },
  { value: '4', label: '4' },
];

/**
 * The Advanced settings group: the job queue's parallelism cap (consumed by
 * the runner once real jobs land — see AGENTS.md "Roadmap" step 5).
 *
 * @returns The rendered group.
 */
export const SettingsAdvanced: FC = () => {
  const [maxParallelJobs, setMaxParallelJobs] = useSetting('maxParallelJobs');

  return (
    <SettingsGroup title="Advanced">
      <SettingsRow label="Max parallel jobs">
        <Select
          size="sm"
          value={String(maxParallelJobs)}
          onChange={(value) => setMaxParallelJobs(Number(value))}
          options={MAX_PARALLEL_JOBS_OPTIONS}
        />
      </SettingsRow>
    </SettingsGroup>
  );
};
