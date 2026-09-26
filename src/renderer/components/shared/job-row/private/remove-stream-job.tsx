import type { FC } from 'react';

import type { RemoveStreamJob } from '@shared/jobs';
import { fileBaseName } from '@shared/utils/file-path';

/**
 * Body line of a remove-stream job card: source (minus the stream) →
 * produced file.
 *
 * @param props - The {@link RemoveStreamJob} to summarize.
 * @returns Inline content for the card's summary line.
 */
export const RemoveStreamJobBody: FC<{ job: RemoveStreamJob }> = ({ job }) => (
  <>
    {job.input.source.name} − stream #{job.input.stream.index} →{' '}
    {fileBaseName(job.input.outputPath)}
  </>
);
