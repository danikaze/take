import type { Job } from '@shared/jobs';
import type { FileDescriptor } from '@shared/media';

/** One planned group: the jobs one ffmpeg invocation will execute, on one source. */
export type PlannedGroup = {
  /** The file every job of the group reads. */
  source: FileDescriptor;
  /** The jobs, in list order. */
  jobs: readonly Job[];
};

/**
 * The compiler's grouping (roadmap 5.12): which pending jobs run together.
 * The rules, in order — (1) jobs sharing an OUTPUT always share a run;
 * (2) jobs sharing only a SOURCE share a run by default; (3) an output that
 * isolates (a re-encode, when such job types exist) never shares a run
 * with other outputs; (4) different sources are different runs. With no
 * isolating output kind yet, (1) and (2) collapse into "one group per
 * source", in order of each source's first pending job; (3) is where a
 * future kind hooks in. Pure; `planRun` turns each group into its plan.
 *
 * @param pending - The pending jobs, in list order.
 * @returns The groups, one per source.
 */
export function compileRuns(pending: readonly Job[]): PlannedGroup[] {
  const groups = new Map<string, { source: FileDescriptor; jobs: Job[] }>();
  for (const job of pending) {
    const group = groups.get(job.input.source.path);
    if (group) {
      group.jobs.push(job);
      continue;
    }
    groups.set(job.input.source.path, {
      source: job.input.source,
      jobs: [job],
    });
  }
  return [...groups.values()];
}
