import type { FC } from 'react';

import type { RemoveStreamJob } from '@renderer/shared/jobs';

/**
 * Body line of a remove-stream job card: source (minus the stream) →
 * produced file.
 *
 * @param props - The {@link RemoveStreamJob} to summarize.
 * @returns Inline content for the card's summary line.
 */
export const RemoveStreamJobBody: FC<{ job: RemoveStreamJob }> = ({ job }) => (
  <>
    {job.source.name} − stream #{job.stream.index} → {job.outputName}
  </>
);
