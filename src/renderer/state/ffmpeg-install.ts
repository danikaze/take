import { atom, getDefaultStore, useAtomValue } from 'jotai';

import * as api from '@renderer/api';
import type { FfmpegInstallStep } from '@renderer/shared/ffmpeg-install-step';
import type { FfmpegBuild, FfmpegSource } from '@shared/api';

import { log } from './logs';

const store = getDefaultStore();
const installStep = atom<FfmpegInstallStep>({ step: 'closed' });
const useInstalledAtom = atom(true);

export function useInstallAndUse(): boolean {
  return useAtomValue(useInstalledAtom);
}

export function useFfmpegInstallStep(): FfmpegInstallStep {
  return useAtomValue(installStep);
}

async function fetchBuilds(): Promise<void> {
  const request: FfmpegInstallStep = { step: 'fetching' };
  store.set(installStep, request);
  try {
    const catalog = await api.listFfmpegBuilds();
    if (store.get(installStep) === request) {
      store.set(installStep, { step: 'selection', catalog });
    }
  } catch (error) {
    log.error('Could not retrieve FFmpeg versions:', error);
    if (store.get(installStep) === request) {
      store.set(installStep, {
        step: 'result',
        error: 'Could not retrieve FFmpeg versions.',
      });
    }
  }
}

function openInstaller(useInstalled: boolean): void {
  if (store.get(installStep).step === 'closed') {
    store.set(useInstalledAtom, useInstalled);
    void fetchBuilds();
  }
}

export function openFfmpegInstaller(): void {
  openInstaller(true);
}

export function openFfmpegManager(): void {
  openInstaller(false);
}

export function closeFfmpegInstaller(): void {
  const { step } = store.get(installStep);
  if (step !== 'download' && step !== 'choosing-existing') {
    store.set(installStep, { step: 'closed' });
  }
}

export async function installFfmpeg(build: FfmpegBuild): Promise<void> {
  const previous = store.get(installStep);
  if (previous.step !== 'selection' && previous.step !== 'result') return;
  const catalog = previous.catalog;
  store.set(installStep, {
    step: 'download',
    progress: { phase: 'download', received: 0 },
    cancelling: false,
  });
  const unsubscribe = api.onApiEvent('ffmpeg.installProgress', (progress) => {
    const state = store.get(installStep);
    if (state.step === 'download') {
      store.set(installStep, { ...state, progress });
    }
  });

  try {
    const result = await api.installFfmpegBuild(
      build.id,
      store.get(useInstalledAtom)
    );
    store.set(installStep, {
      step: 'result',
      build,
      catalog,
      error: result.ok ? undefined : result.error,
    });
  } catch (error) {
    log.error('FFmpeg installation failed:', error);
    store.set(installStep, {
      step: 'result',
      build,
      catalog,
      error: 'Could not install FFmpeg.',
    });
  } finally {
    unsubscribe();
  }
}

export async function cancelInstall(): Promise<void> {
  const state = store.get(installStep);
  if (
    state.step !== 'download' ||
    state.cancelling ||
    state.progress.phase === 'validate'
  )
    return;
  store.set(installStep, { ...state, cancelling: true });
  try {
    await api.cancelFfmpegInstall();
  } catch (error) {
    log.error('Could not cancel the FFmpeg installation:', error);
    const latest = store.get(installStep);
    if (latest.step === 'download') {
      store.set(installStep, { ...latest, cancelling: false });
    }
  }
}

export function backToFfmpegSelection(): void {
  const state = store.get(installStep);
  if (state.step !== 'result') return;
  if (state.catalog) {
    store.set(installStep, {
      step: 'selection',
      catalog: state.catalog,
      selected: state.build?.id,
    });
  } else {
    void fetchBuilds();
  }
}

export function refreshFfmpegBuilds(): void {
  if (store.get(installStep).step === 'selection') {
    void fetchBuilds();
  }
}

export async function chooseExistingFfmpeg(): Promise<void> {
  const previous = store.get(installStep);
  if (
    previous.step !== 'selection' &&
    previous.step !== 'fetching' &&
    previous.step !== 'result'
  )
    return;
  const catalog = previous.step === 'fetching' ? undefined : previous.catalog;
  store.set(installStep, { step: 'choosing-existing' });
  try {
    const result = await api.chooseExistingFfmpeg();
    if (!result) {
      if (previous.step !== 'fetching') {
        store.set(installStep, previous);
      } else {
        void fetchBuilds();
      }
      return;
    }
    const failed = result.ok ? [] : Object.keys(result.errors);
    store.set(installStep, {
      step: 'result',
      catalog,
      error: result.ok
        ? undefined
        : `The selected ${failed.join(' and ')} could not run. Check the files and try again.`,
    });
  } catch (error) {
    log.error('Could not select existing FFmpeg tools:', error);
    store.set(installStep, {
      step: 'result',
      catalog,
      error: 'Could not select the existing FFmpeg tools.',
    });
  }
}

export async function selectInstalledFfmpeg(
  source: FfmpegSource | 'detected'
): Promise<void> {
  const { step } = store.get(installStep);
  if (step !== 'selection' && step !== 'fetching' && step !== 'result') return;
  store.set(installStep, { step: 'choosing-existing' });
  try {
    const selected =
      source === 'detected'
        ? await api.selectFfmpegSource('system', true)
        : await api.selectFfmpegSource(source);
    if (selected) {
      store.set(installStep, { step: 'closed' });
      return;
    }
  } catch (error) {
    log.error('Could not select FFmpeg source:', error);
  }
  store.set(installStep, {
    step: 'result',
    error: 'The selected ffmpeg and ffprobe tools are unavailable.',
  });
}
