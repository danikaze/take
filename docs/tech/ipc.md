# IPC / application API pattern (IMPORTANT)

Security invariants — never weaken these in `BrowserWindow.webPreferences`:
`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The renderer never sees
`ipcRenderer`; only the typed, allowlisted bridge (`window.appApi`), the static
`window.appConstants` object (no IPC behind it — see "App identity & build info"; renderer
code consumes it only through `useAppConstants()` in `src/renderer/shared/app-constants`,
never the global) and the preload-native `window.appFiles` helpers (`getPathForFile`,
wrapped by `renderer/api`). The renderer's CSP lives in `src/renderer/index.html`;
`media-src` allows `'self'` and the app's own `take-media:` scheme, whose handler serves
ONLY the file `media.open` accepted and that file's audio proxies, by random
id — never `file:`, never `blob:`.

The API is **typed end-to-end at compile time** and organized in **namespaces**
(`app`, `settings`, `jobs`, `media`, `dialogs`, …): the bridge shape is
`window.appApi.<namespace>.<method>(…)` (channel `take:<namespace>.<method>`),
and each namespace lives in its own pair of files — contract in
`src/shared/api/<namespace>.ts`, implementations in `src/main/api/<namespace>.ts`.
React components still call plain flat async functions
(`const info = await getAppInfo()`) with no knowledge of IPC or namespaces.

## Adding a new API method (follow exactly)

1. **`src/shared/api/<namespace>.ts`** — add the method signature to the namespace's
   `<Namespace>ApiNamespace` type (+ any payload types) and its name to the
   `<NAMESPACE>_METHOD_NAMES` tuple. A compile-time guard in `src/shared/api/index.ts`
   fails the typecheck if you forget the allowlist entry; the tuple's `satisfies`
   clause catches a misspelled name. A NEW namespace gets its own file plus three
   one-liners in `src/shared/api/index.ts`: `export * from './<namespace>'`, a
   property in `AppApi`, and its tuple in `API_METHOD_NAMES` (whose `satisfies`
   clause catches a missing namespace).
2. **`src/main/api/<namespace>.ts`** — implement it in that namespace's
   `AppApi['<namespace>']`-typed handlers object (missing/mistyped implementation =
   compile error). A NEW namespace also gets wired into the `handlers: AppApi` object
   in `src/main/api/index.ts`; method registration is automatic (loops over the
   allowlist).
3. **`src/renderer/api/private/<namespace>.ts`** — add the one-line typed wrapper:
   `export const myMethod: AppApi['ns']['myMethod'] = (...) => bridge().ns.myMethod(...)`,
   and re-export it from `src/renderer/api/index.ts` (a NEW namespace gets its own
   `private/<namespace>.ts` file).
4. **`src/renderer/state/<domain>.ts`** — components never call the wrapper
   directly (boundaries-enforced): expose the data/action through the owning
   state domain's hooks (see [State management](state-management.md) for the read/write/push atom
   shapes).
5. The preload needs **no changes** — it builds the bridge from the allowlist.
6. Add/extend unit tests in `tests/unit` when the method carries logic worth testing.

Treat IPC arguments as untrusted at runtime (validate in main-process handlers once real
file-system/ffmpeg operations land).

## Adding an API event (main → renderer push)

Events are the ONLY main→renderer direction (callbacks never cross IPC). Each event
has its own channel, `take:<namespace>.<event>` (`apiEventChannel`), exactly as each
method has `take:<namespace>.<method>` (`apiChannel`). See [the IPC decision](adr.md#typed-and-limited-electron-boundary).

1. **`src/shared/api/<namespace>.ts`** — add the event to the namespace's
   `<Namespace>ApiEvents` type (`'<namespace>.<event>': PayloadType`) and its name to
   the `<NAMESPACE>_EVENT_NAMES` tuple; `src/shared/api/index.ts` composes
   `AppApiEvents`/`API_EVENT_NAMES` with the same `satisfies` + compile-time guards
   as the methods.
2. **`src/main/…`** — emit through `emitApiEvent(name, payload)`
   (`src/main/api/events.ts`: `webContents.send` to every window). Payloads are
   full snapshots for state updates. Waveform reads also send request-scoped
   batches with explicit bucket offsets.
3. **`src/renderer/api`** needs no per-event wrapper: the generic
   `onApiEvent(name, listener)` (`private/events.ts`) is typed by the composed
   `AppApiEvents`, so the new name is accepted the moment step 1 lands.
4. **`src/renderer/state/<domain>.ts`** — the state domain subscribes and writes its
   atom(s) through `getDefaultStore()`; components never see events. Data the app
   shell needs at all times (the jobs mirror, for the badge) subscribes from a
   `load…()` awaited in `main.tsx` — subscribe FIRST, then hydrate from the
   namespace's `list()`; data only a mounted screen shows may use `onMount`.
5. The preload needs **no changes** — `events.on` does the `ipcRenderer.on` for the
   event's channel, wrapped so the `IpcRendererEvent` never reaches the page.
6. `tests/unit/api.test.ts` already covers every allowlisted name (channel rule,
   no collision with a method channel); add a case only when a payload carries
   logic worth testing.

## Debugging IPC traffic

`@electron/devtron` (devDependency) adds a "Devtron" tab to DevTools that logs every
`ipcMain`/`ipcRenderer` message (channel, direction, args). It's installed in
`src/main/index.ts` — gated on `!app.isPackaged` so it never ships in packaged builds — and
must run before any window/session is created, or early IPC events are missed. `npm run dev`
also auto-opens DevTools for this reason. On the very first launch of a fresh user-data dir,
expect a one-time `Failed to start Devtron service-worker ... trying again` warning in the
terminal — this is Devtron's own documented first-run workaround, not an error; it resolves
itself once the extension's service worker registers.
