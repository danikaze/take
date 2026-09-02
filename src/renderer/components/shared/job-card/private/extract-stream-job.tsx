import type { FC } from 'react';

import type { ExtractStreamJob } from '@renderer/shared/jobs';

/**
 * Body line of an extract-stream job card: source file → produced file.
 *
 * @param props - The {@link ExtractStreamJob} to summarize.
 * @returns Inline content for the card's summary line.
 */
export const ExtractStreamJobBody: FC<{ job: ExtractStreamJob }> = ({
  job,
}) => (
  <>
    {job.source.name} → {job.outputName}
  </>
);
