// lint-staged runs the nearest config from its own directory. Only match
// editable inputs so a release full of generated HTML triggers no tasks here.
export default {
  '{*.md,*.mjs,*.json,.vscode/*.json,src/**/*,scripts/**/*}': 'npm run format:files --',
  '{package.json,package-lock.json,tsconfig.json,astro.config.mjs,src/**/*,scripts/**/*}':
    () => 'npm run check',
};
