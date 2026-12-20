/**
 * lint-staged configuration — drives the `pre-commit` hook (`.husky/pre-commit`).
 *
 * The hook runs with `--concurrent false`, so the groups below execute in
 * declaration order: prettier first (formats the staged files and lint-staged
 * re-stages the result), then the checks validate the formatted content.
 *
 * Prettier is the one PER-FILE task (`--write` on exactly the staged files —
 * fast, and it can't touch files outside the commit). The check tasks are
 * whole-project npm scripts instead: `tsc` can only typecheck a whole project
 * (a single file in isolation is meaningless, and a staged file can break a
 * module that isn't staged), and `npm run lint` is `eslint .`. Their task is
 * therefore a function that ignores the matched file list, so each script
 * runs exactly once per commit however many files are staged.
 *
 * The check glob only decides *whether* typecheck+lint run: a commit touching
 * just docs or assets skips them (prettier still formats it), while any code,
 * tsconfig, or package.json change triggers both. Because lint-staged stashes
 * unstaged changes first, everything sees exactly what is being committed.
 */
import { relative, sep } from 'node:path';

/** Staged paths that make a typecheck + lint run worthwhile. */
const CHECKED_FILES =
  '{*.{ts,tsx,mts,cts,js,jsx,mjs,cjs},tsconfig*.json,package.json}';

const config = {
  // lint-staged appends the staged paths after the `--`; `npm run format` is
  // the single home of the prettier flags (repo-wide: `npm run format:all`).
  '*': 'npm run format --',
  [CHECKED_FILES]: (files) =>
    files.some(
      (file) => !relative(import.meta.dirname, file).startsWith('pages' + sep)
    )
      ? ['npm run typecheck', 'npm run lint']
      : [],
};

export default config;
