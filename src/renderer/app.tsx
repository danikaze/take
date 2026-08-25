import type { AppInfo, PingResult } from '../shared/api';
import { getAppInfo, ping } from './api';
import { Button, Field, Input, Label } from '@headlessui/react';
import { useEffect, useState } from 'react';
import type { FC } from 'react';

const App: FC = () => {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [message, setMessage] = useState('Hello from the renderer!');
  const [pong, setPong] = useState<PingResult | null>(null);

  useEffect(() => {
    getAppInfo().then(setInfo).catch(console.error);
  }, []);

  const sendPing = (): void => {
    ping(message).then(setPong).catch(console.error);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 bg-slate-950 p-8 text-slate-100">
      <header className="text-center">
        <h1 className="text-3xl font-bold tracking-tight">Electron Sub App</h1>
        <p className="mt-2 text-slate-400">
          Hello world — boilerplate is up and the typed IPC bridge works.
        </p>
      </header>

      <section
        data-testid="app-info"
        className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6"
      >
        <h2 className="mb-4 text-sm font-semibold tracking-widest text-slate-400 uppercase">
          App info (from the main process)
        </h2>
        {info ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <dt className="text-slate-400">App version</dt>
            <dd className="text-right font-mono">{info.appVersion}</dd>
            <dt className="text-slate-400">Electron</dt>
            <dd className="text-right font-mono">{info.electronVersion}</dd>
            <dt className="text-slate-400">Chromium</dt>
            <dd className="text-right font-mono">{info.chromeVersion}</dd>
            <dt className="text-slate-400">Node.js</dt>
            <dd className="text-right font-mono">{info.nodeVersion}</dd>
            <dt className="text-slate-400">Platform</dt>
            <dd className="text-right font-mono">{info.platform}</dd>
          </dl>
        ) : (
          <p className="text-sm text-slate-500">Loading…</p>
        )}
      </section>

      <section className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6">
        <h2 className="mb-4 text-sm font-semibold tracking-widest text-slate-400 uppercase">
          IPC round-trip
        </h2>
        <Field className="flex flex-col gap-2">
          <Label className="text-sm text-slate-400">Message</Label>
          <Input
            data-testid="ping-input"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm outline-none data-focus:border-sky-500"
          />
        </Field>
        <Button
          data-testid="ping-button"
          onClick={sendPing}
          className="mt-4 w-full rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white data-hover:bg-sky-500 data-active:bg-sky-700"
        >
          Ping the main process
        </Button>
        {pong && (
          <p
            data-testid="ping-result"
            className="mt-4 text-sm text-emerald-400"
          >
            Echoed “{pong.echoed}” at {pong.receivedAt}
          </p>
        )}
      </section>
    </div>
  );
};

export default App;
