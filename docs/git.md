# Git workflow

Leave edits unstaged. The user manages the index and history to review changes
between requests. Never stage, unstage, commit, stash, or otherwise change the
index or history.

Return each draft in a fenced Markdown code block, ready to copy. Keep scope
notes and other commentary outside the block.

## Commit messages

When asked to draft a commit message, review the staged diff unless the user
specifies another scope. If nothing is staged, say so and identify the scope
of any suggested message.

- Summarize the intent in a title of at most 72 characters.
- Start with a capitalized verb in the imperative mood. Omit the trailing
  period and Conventional Commit prefixes such as `feat:` and `fix:`.
- Add a body only when the motivation or impact needs explanation. Separate
  the title and each paragraph with a blank line. Body lines can be unwrapped.
- Prefer Markdown, including backticks for code identifiers, in both title and body.

## Pull request descriptions

Unless the user specifies another scope, review the cumulative diff from the
merge base with the target branch to the pull request head (`git diff base...head`).

Explain the goal and what changes for users or maintainers. Group related
changes by intent. Skip the code walkthrough and omit intermediate changes
that were reverted before the final diff.
