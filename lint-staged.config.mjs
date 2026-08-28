/**
 * lint-staged configuration — drives the `pre-commit` hook (`.husky/pre-commit`).
 *
 * Both tasks are whole-project npm scripts rather than per-file commands: `tsc`
 * can only typecheck a whole project (a single file in isolation is meaningless,
 * and a staged file can break a module that isn't staged), and `npm run lint` is
 * `eslint .`. The task is therefore a function that ignores the matched file
 * list, so each script runs exactly once per commit however many files are
 * staged.
 *
 * The glob only decides *whether* they run: a commit touching just docs or
 * assets skips straight through, while any code, tsconfig, or package.json
 * change triggers both checks.
 */

/** Staged paths that make a typecheck + lint run worthwhile. */
const CHECKED_FILES =
  '{*.{ts,tsx,mts,cts,js,jsx,mjs,cjs},tsconfig*.json,package.json}';

const config = {
  [CHECKED_FILES]: () => ['npm run typecheck', 'npm run lint'],
};

export default config;
