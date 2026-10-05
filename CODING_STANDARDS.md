# Coding Standards

Project-specific conventions that go beyond what the linter/formatter already enforce.
This file grows over time — append new directives as they come up instead of relying on
tribal knowledge. Each entry should say _what_ the rule is and _why_, so future
exceptions can be judged on their merits rather than by rote.

## TypeScript

### Prefer `type` over `interface`

Use `type` for all type definitions, including object shapes (`AppInfo`, `AppApi`, etc.).
Reserve `interface` for the one case `type` cannot cover: augmenting an existing global/
ambient declaration via declaration merging (e.g. `declare global { interface Window {...} }`
in [src/renderer/env.d.ts](src/renderer/env.d.ts)).

Enforced by `@typescript-eslint/consistent-type-definitions` in
[eslint.config.mjs](eslint.config.mjs) (`npm run lint`). The `env.d.ts` exception carries an
inline `eslint-disable-next-line` with its justification — any other `interface` should be
treated as a lint error, not a style choice.

### Unit-bearing values: alias types, not name suffixes

Don't encode a value's unit in the property name (`durationSeconds`, `sizeBytes`,
`delayMs`); name the property for what it is and carry the unit in its type, using the
aliases from [src/shared/types](src/shared/types/index.ts):

```ts
// Bad
durationSeconds?: number;
sizeBytes?: number;

// Good
duration?: Seconds;
size?: Bytes;
```

Add new aliases there as new units appear (`Milliseconds`, `Pixels`, …) instead of
declaring them locally.

Why: call sites read naturally (`file.duration`) while hover/autocomplete still states
the unit, and the unit is documented once (on the alias) instead of re-encoded in every
property name. The aliases are structural, not nominal — a plain `number` still
assigns — so this is a readability convention, not type-level unit safety.

### `if` bodies take braces; the ONLY brace-less one-liner is a bare guard return

Every `if` body gets braces, with exactly one exception: a guard clause returning
nothing meaningful — `return;`, `return undefined;`, or an empty/falsy literal
(`return '';`, `return null;`) — collapses onto one line, brace-less, when the whole
`if (...) return ...;` fits:

```ts
if (!onSeek || disabled || duration <= 0) return;
```

Any other body — an assignment, a call, a `return` of a real value — is NOT a guard
and never rides one-line on the `if`. When the conditional wraps the rest of the
function's work, invert it into a guard instead of bracing:

```ts
// Bad — an assignment is not one of the supported one-liner cases
if (productName) document.title = productName;

// Good — inverted guard; the work stands on its own line
if (!productName) return;
document.title = productName;
```

Why: the one-line form is reserved for preconditions, so a brace-less `if ... return;`
reads as "bail early" at a glance and nothing else ever hides work in an `if` tail.
Same spirit as the clsx class grouping: scannability over rote uniformity.

## React

### Import from `react`, never reach through the `React` namespace

Import everything needed from `react` by name — `import { useState, type FC, type ReactNode } from 'react';`
(split `import`/`import type` however `verbatimModuleSyntax` prefers) — instead of a default
`import React from 'react'` used only to reach through it (`React.FC`, `React.ReactNode`,
`React.JSX.Element`, `React.StrictMode`).

```ts
// Bad
import React from 'react';
function Button(props: ButtonProps): React.JSX.Element { ... }

// Good
import type { FC } from 'react';
const Button: FC<ButtonProps> = (props) => { ... };
```

Why: with the modern JSX transform, a default `React` import exists only to hang namespaced
lookups off of — every one of those (`React.FC`, `React.JSX.Element`, `React.StrictMode`, ...)
has a named equivalent exported directly from `react`. Naming the import makes the actual
dependency explicit and lets unused-import lint rules do their job.

### Components are `const` arrow functions typed with `FC`, not `function` declarations

```ts
// Bad
export function Button({ variant, children }: ButtonProps): React.JSX.Element { ... }

// Good
export const Button: FC<ButtonProps> = ({ variant, children }) => { ... };
```

`FC<Props>` already types the parameter and return value, so no separate `: JSX.Element`
annotation is needed on the function body.

**Exception — generic components.** `FC` cannot express a type parameter, so a component
generic over its props (e.g. `Select<T>`, `RadioGroup<T>`) keeps a plain generic arrow
function with an explicit return type instead:

```ts
import type { JSX } from 'react';

export const Select = <T extends string = string>({
  value,
  onChange,
}: SelectProps<T>): JSX.Element => { ... };
```

A component with no props (a story helper, `App`) uses `FC` with no type argument:
`const App: FC = () => { ... };`.

Why: a `const` bound to `FC<Props>` reads the same way at every call site (name, colon,
type, arrow) regardless of whether the component takes props, is generic, or returns
`null` conditionally, and keeps the component's type declaration next to its name instead
of trailing after the parameter list.

### No native `title` tooltips — wrap the trigger in `ui/tooltip`

User-facing hints never use the native `title` attribute (unstyled, delayed, invisible to
touch/keyboard, and not theme-aware): wrap the trigger in `ui/tooltip` — or use
`ui/tooltip-icon` when the hint annotates a label/heading rather than a control.
`ui/button` deliberately has no `title` prop; an icon-only button gets its accessible
NAME through its `ariaLabel` prop (a tooltip is a hover-only description, not a name).

```tsx
// Bad
<Button size="sm" title="Zoom out (wider window)" onClick={onZoomOut}>−</Button>

// Good
<Tooltip content="Zoom out (wider window)">
  <Button size="sm" onClick={onZoomOut}>−</Button>
</Tooltip>
```

Make sure tooltips don't expand into long lines (keep it `max-w-xs` ~50 characters), so a hint never runs across the screen, but a wall of wrapped text is no better.

## UI copy

### The command modifier key renders via `useAppConstants()`

Any UI copy that shows the platform's command modifier — tooltips, shortcut
hints, story helper text — interpolates `cmdOrControlKeySymbol` from the
`useAppConstants()` hook
([src/renderer/shared/app-constants](src/renderer/shared/app-constants/index.tsx))
instead of hardcoding one platform's key or listing both (`⌘/Ctrl`). The same
goes for any platform branching in components: use the hook's derived
`isMac`/`isWindows`/`isLinux`, never a raw `platform === '…'` comparison.

```tsx
// Bad
<Tooltip content="Zoom in — or Ctrl/⌘-scroll the strip">

// Good
const { cmdOrControlKeySymbol } = useAppConstants();
<Tooltip content={`Zoom in — or scroll the strip holding ${cmdOrControlKeySymbol}`}>
```

In the app the value derives from the preload-exposed `window.appConstants`
(`⌘` on macOS, `Ctrl` elsewhere — the OS cannot change under a running app);
in Storybook the toolbar's Platform switch flips it live, and where no
provider or preload runs (component tests) it deterministically defaults to
macOS — acceptable because these labels are cosmetic, never behavioral. TSDoc
and comments may still spell out both modifiers when documenting
cross-platform behavior (`event.metaKey || event.ctrlKey`).

Related caution: don't write hints that read as `Ctrl`/`⌘` + `-`/`+` key
chords — those are Chromium's native whole-window zoom accelerators, not
app shortcuts; phrase gesture hints unambiguously ("scroll … holding ⌘").

### File names, extensions, and other literal strings render via `ui/code`

UI copy that quotes a literal, technical fragment — a file name, an
extension, a codec/container name, a command flag — wraps it in `ui/code`
(inline by default) instead of raw text or manual quote marks.

```tsx
// Bad
<p>"{file.name}" is not a supported video file.</p>

// Good
<p><Code>{file.name}</Code> is not a supported video file.</p>
```

Why: `ui/code` renders the fragment in a monospace, bordered chip that's
visually unambiguous regardless of what the string itself contains (a name
with its own quote marks, an empty string, …) — quote characters in prose
are ambiguous both visually and typographically (straight vs curly), and
don't distinguish "this is literal data" from ordinary emphasis.

## Logging

### Log through the app's `log`, never `console`

App code logs through the application logger: `log` from `@main/logs` in the
main process, `log` from `@renderer/state/logs` in the renderer (state code and
screens — `shared/` and `ui/` components are props-only and never log). Both
are called like `console`: `log.error('Could not write the file:', error)`.
`no-console` is an eslint error under `src/`.

```ts
// Bad
console.error('System detection of ffmpeg failed:', error);

// Good
log.error('System detection of ffmpeg failed:', error);
```

Why: the logger's transports decide where an entry goes — the log file (at the
level the user picked), the dev console, and the Logs screen, which a user can
read and a bug report can quote. A `console` call reaches none of them in a
packaged build.

Pick the level by what the entry means, not by how loud it should be:

- `error` — something failed (a run, a write, an uncaught exception).
- `warn` — something is off but the app carried on (a healed setting, a binary
  that didn't resolve, a file that couldn't be opened).
- `info` — a notable step of the app's life (a run finished, a file opened, a
  setting that changes behavior changed).
- `debug` — detail for diagnosing (the command a run spawns, a job staged).

Pass an `Error` as its own argument (`log.error('Saving failed:', error)`), not
interpolated into the string: the logger prints its stack and cause. A run's
ffmpeg output is NOT application log — it stays on the run (`Run.log`).

## Comments / TSDoc

Every exported function, React component, hook, and utility carries a TSDoc block
(`/** … */`) — even when it feels verbose. Required contents:

- A one-or-two sentence description of what it does and when to use it.
- One `@param` tag per parameter. For React components, that is the destructured
  `props` parameter — link its type (e.g. `@param props - {@link ButtonProps}.`).
- A `@returns` tag describing the return value. **Omit it only when the function
  returns `void`.**
- An `@example` tag (with a fenced code block) whenever usage is not obvious from
  the signature — multi-part components (`RadioGroup` + `RadioButton`), generics,
  factories, non-trivial callbacks.
- `@typeParam` for generic type parameters.

Every prop in a component's `Props` type gets its own `/** … */` line — including
"obvious" ones like `className` and `children` — so IDEs surface the documentation
while writing code. The same applies to every field of any exported type, and the
type itself gets a block linking back to its component (`/** Props for {@link X}. */`).

Non-exported helpers follow the same rules when they have parameters or a return
value worth explaining; a plain one-line description is fine for trivial ones.

Why: IDE hover/autocomplete becomes self-documenting, and future maintainers (human
or agent) don't need to open a component's source to use it correctly.
