# Coding Standards

Project-specific conventions that go beyond what the linter/formatter already enforce.
This file grows over time — append new directives as they come up instead of relying on
tribal knowledge. Each entry should say *what* the rule is and *why*, so future
exceptions can be judged on their merits rather than by rote.

## TypeScript

### Prefer `type` over `interface`

Use `type` for all type definitions, including object shapes (`AppInfo`, `AppApi`, etc.).
Reserve `interface` for the one case `type` cannot cover: augmenting an existing global/
ambient declaration via declaration merging (e.g. `declare global { interface Window {...} }`
in [src/renderer/src/env.d.ts](src/renderer/src/env.d.ts)).

Enforced by `@typescript-eslint/consistent-type-definitions` in
[eslint.config.mjs](eslint.config.mjs) (`npm run lint`). The `env.d.ts` exception carries an
inline `eslint-disable-next-line` with its justification — any other `interface` should be
treated as a lint error, not a style choice.
