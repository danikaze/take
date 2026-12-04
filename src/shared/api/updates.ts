export type AppUpdateStatus =
  | { state: 'idle' | 'checking' | 'current' }
  | { state: 'manual'; version: string; url: string; directDownload: boolean }
  | { state: 'available'; version: string; message?: string }
  | {
      state: 'downloading' | 'restarting';
      version: string;
    }
  | { state: 'ready'; version: string; waitingForJobs?: boolean }
  | { state: 'error'; message: string };

export type UpdatesApiNamespace = {
  getStatus(): Promise<AppUpdateStatus>;
  check(): Promise<void>;
  download(): Promise<void>;
  restart(): Promise<void>;
};

export type UpdatesApiEvents = { 'updates.changed': AppUpdateStatus };

export const UPDATES_EVENT_NAMES = [
  'updates.changed',
] as const satisfies readonly (keyof UpdatesApiEvents)[];

export const UPDATES_METHOD_NAMES = [
  'getStatus',
  'check',
  'download',
  'restart',
] as const satisfies readonly (keyof UpdatesApiNamespace)[];
