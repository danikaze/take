import type { FC } from 'react';

import type { AddStreamJob } from '@renderer/shared/jobs';

/**
 * Body line of an add-stream job card: added file + source → produced file.
 *
 * @param props - The {@link AddStreamJob} to summarize.
 * @returns Inline content for the card's summary line.
 */
export const AddStreamJobBody: FC<{ job: AddStreamJob }> = ({ job }) => (
  <>
    {job.file.name} + {job.source.name} → {job.outputName}
  </>
);
