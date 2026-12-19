import { getDefaultStore } from 'jotai';

import { listJobs, restorePendingJobs } from '@renderer/api';
import { isEditableJob } from '@shared/jobs';
import type { Job, PendingJobChange } from '@shared/jobs';

import { log } from '../logs';
import { cueEditsAtom } from './subtitle-editing-atoms';
import type { CueEditRevision } from './subtitle-editing-atoms';

type CueChange = {
  key: number | string;
  before: CueEditRevision;
  after: CueEditRevision;
};

type ActionOptions = {
  group?: object | 'stream-drag';
  cue?: CueChange;
  sameCue?: (before: CueEditRevision, after: CueEditRevision) => boolean;
};

type Entry = { jobs: PendingJobChange[]; cues: CueChange[] };
type CueAction = {
  stage: () => Promise<void>;
  options: ActionOptions & { cue: CueChange };
};

const store = getDefaultStore();
const undo: Entry[] = [];
let redo: Entry[] = [];
let group:
  | {
      identity: NonNullable<ActionOptions['group']>;
      redo: Entry[];
      evicted?: Entry;
    }
  | undefined;
let revision = 0;
let tail = Promise.resolve();
let waitingCueAction: CueAction | undefined;

function enqueue<T>(action: () => Promise<T>): Promise<T> {
  const result = tail.then(action);
  tail = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}

/** Run admission waits for all pending edits and history restores. */
export async function flushWorkspaceActions(): Promise<void> {
  let pending: Promise<void>;
  do {
    pending = tail;
    await pending;
  } while (pending !== tail);
}

export function resetWorkspaceHistory(): void {
  revision++;
  undo.length = 0;
  redo = [];
  group = undefined;
  waitingCueAction = undefined;
}

async function jobRevisions(): Promise<Map<string, Job>> {
  return new Map((await listJobs()).map((job) => [job.id, job]));
}

function sameJob(before: Job | undefined, after: Job | undefined): boolean {
  return (
    before === after ||
    (before?.type === after?.type &&
      JSON.stringify(before?.input) === JSON.stringify(after?.input))
  );
}

function jobChanges(
  before: Map<string, Job>,
  after: Map<string, Job>
): PendingJobChange[] {
  return [...new Set([...before.keys(), ...after.keys()])].flatMap((id) => {
    const original = before.get(id);
    const current = after.get(id);
    if (
      (original && !isEditableJob(original)) ||
      (current && !isEditableJob(current))
    )
      return [];
    return sameJob(original, current)
      ? []
      : [{ id, before: original, after: current }];
  });
}

function reverse(changes: readonly PendingJobChange[]): PendingJobChange[] {
  return changes.map(({ id, before, after }) => ({
    id,
    before: after,
    after: before,
  }));
}

function applyCues(
  changes: readonly CueChange[],
  side: 'before' | 'after'
): void {
  if (changes.length === 0) return;
  const next = new Map(store.get(cueEditsAtom));
  for (const change of changes) {
    const cue = change[side];
    if (cue === undefined) next.delete(change.key);
    else next.set(change.key, cue);
  }
  store.set(cueEditsAtom, next);
}

function combineJobs(first: Entry, next: Entry): PendingJobChange[] {
  const changes = new Map(first.jobs.map((change) => [change.id, change]));
  for (const change of next.jobs) {
    const previous = changes.get(change.id);
    changes.set(
      change.id,
      previous ? { ...previous, after: change.after } : change
    );
  }
  return [...changes.values()].filter(
    ({ before, after }) => !sameJob(before, after)
  );
}

/** Records one user action, including every pending job it staged or discarded. */
export function recordPendingAction<T>(
  action: () => Promise<T>,
  options: ActionOptions = {}
): Promise<T | undefined> {
  waitingCueAction = undefined;
  const generation = revision;
  return enqueue(async () => {
    if (generation !== revision) return undefined;
    const before = await jobRevisions();
    if (generation !== revision) return undefined;
    const oldCues = store.get(cueEditsAtom);
    try {
      return await action();
    } finally {
      if (generation === revision) {
        const after = await jobRevisions();
        if (generation === revision) {
          const changes = jobChanges(before, after);
          const cueChanges = options.cue
            ? [options.cue]
            : changes.flatMap(({ before, after }) => {
                if (after || before?.type !== 'add-stream') return [];
                const key = before.input.replacesStream ?? before.id;
                const previous = oldCues.get(key);
                return previous === undefined
                  ? []
                  : [{ key, before: previous, after: undefined }];
              });
          await record(
            { jobs: changes, cues: cueChanges },
            options,
            generation
          );
        }
      }
    }
  });
}

/** Replaces obsolete staging writes while preserving the gesture's first overlay. */
export function recordCueAction(
  stage: CueAction['stage'],
  options: CueAction['options']
): void {
  const waiting = waitingCueAction;
  if (
    waiting &&
    options.group !== undefined &&
    waiting.options.group === options.group &&
    waiting.options.cue.key === options.cue.key
  ) {
    waiting.stage = stage;
    waiting.options.cue.after = options.cue.after;
    return;
  }
  const action = { stage, options };
  const pending = recordPendingAction(() => {
    if (waitingCueAction === action) waitingCueAction = undefined;
    return action.stage();
  }, options);
  waitingCueAction = action;
  void pending.catch((error: unknown) =>
    log.error('Could not stage subtitle edits:', error)
  );
}

async function record(
  entry: Entry,
  options: ActionOptions,
  generation: number
): Promise<void> {
  const noCueChange = ({ before, after }: CueChange): boolean =>
    before === after || options.sameCue?.(before, after) === true;
  if (entry.jobs.length === 0 && entry.cues.every(noCueChange)) {
    restoreEqualCueRevisions(entry.cues);
    return;
  }
  const previous = undo.at(-1);
  if (
    options.group !== undefined &&
    group?.identity === options.group &&
    previous
  ) {
    const jobs = combineJobs(previous, entry);
    const firstCue = previous.cues[0];
    const lastCue = entry.cues[0];
    const cues =
      firstCue && lastCue
        ? [{ ...firstCue, after: lastCue.after }]
        : [...previous.cues, ...entry.cues];
    const sameCues = cues.every(noCueChange);
    // A cue gesture may temporarily remove and recreate its replacement job.
    const removed = jobs.filter(({ after }) => !after);
    const added = jobs.filter(({ before }) => !before);
    const sameJobs =
      jobs.length === 0 ||
      (jobs.length === 2 &&
        removed.length === 1 &&
        added.length === 1 &&
        sameJob(removed[0]?.before, added[0]?.after));
    const returnedToStart =
      sameCues &&
      sameJobs &&
      (jobs.length === 0 || (await restorePendingJobs(reverse(jobs))));
    if (generation !== revision) return;
    if (returnedToStart) {
      undo.pop();
      if (group.evicted) undo.unshift(group.evicted);
      redo = group.redo;
      group = undefined;
      restoreEqualCueRevisions(cues);
      return;
    }
    undo[undo.length - 1] = { jobs, cues };
    return;
  }
  undo.push(entry);
  const evicted = undo.length > 100 ? undo.shift() : undefined;
  group =
    options.group === undefined
      ? undefined
      : { identity: options.group, redo, evicted };
  redo = [];
}

function restoreEqualCueRevisions(cues: readonly CueChange[]): void {
  const current = store.get(cueEditsAtom);
  applyCues(
    cues.filter(
      ({ key, before, after }) => before !== after && current.get(key) === after
    ),
    'before'
  );
}

/** Skips edits whose jobs have since been admitted or completed. */
export function restoreWorkspaceHistory(
  direction: 'undo' | 'redo',
  prepareCueSelection: () => () => void
): void {
  const generation = revision;
  waitingCueAction = undefined;
  void enqueue(async () => {
    if (generation !== revision) return;
    group = undefined;
    const from = direction === 'undo' ? undo : redo;
    const to = direction === 'undo' ? redo : undo;
    for (let entry = from.at(-1); entry; entry = from.at(-1)) {
      const restoreSelection = prepareCueSelection();
      const changes = direction === 'undo' ? reverse(entry.jobs) : entry.jobs;
      const restored =
        changes.length === 0 || (await restorePendingJobs(changes));
      if (generation !== revision) return;
      from.pop();
      if (!restored) continue;
      applyCues(entry.cues, direction === 'undo' ? 'before' : 'after');
      restoreSelection();
      to.push(entry);
      return;
    }
  }).catch((error: unknown) =>
    log.error('Could not restore workspace history:', error)
  );
}
