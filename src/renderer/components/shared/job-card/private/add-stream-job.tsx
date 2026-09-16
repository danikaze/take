import type { FC } from 'react';

import type { AddStreamJob } from '@shared/jobs';
import { fileBaseName } from '@shared/utils/file-path';

/**
 * Body line of an add-stream job card: added file + source → produced file.
 *
 * @param props - The {@link AddStreamJob} to summarize.
 * @returns Inline content for the card's summary line.
 */
export const AddStreamJobBody: FC<{ job: AddStreamJob }> = ({ job }) => (
  <>
    {job.input.file.name} + {job.input.source.name} →{' '}
    {fileBaseName(job.input.outputPath)}
  </>
);
