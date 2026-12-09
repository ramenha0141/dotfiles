---
name: pull-request
description: Use when creating or updating a GitHub pull request (gh pr create, gh pr edit, gh stack submit, or a push to a branch that has a PR), when rewriting a PR description, or when adding before/after UI screenshots to a PR.
---

# Pull request

`SKILL_DIR` is the folder that holds this file. In a stack, check out each layer that has a PR and run these steps there.

1. Push the branch.
2. Write the body (below), then revise it with the `yomiyasu` skill (see "Revise"). Skip this step for an existing PR unless the user asked for a new body or the new commits make the body wrong.
3. If the diff changes what renders (components, styles, templates, icons, UI copy, doc-site pages), run steps 1-6 of `screenshots.md`.
4. Apply the body:
   - Existing PR: `gh pr edit <n> --body-file <file>` if you have a new body, then step 7 of `screenshots.md` if you have pairs.
   - New PR with pairs: step 7 of `screenshots.md` creates it.
   - New PR without pairs: `gh pr create --base <base> --title <title> --assignee @me --body-file <file>`.

## Body

Write it yourself to a temp file by following `body-spec.md`. For an existing PR, rewrite its body from `gh pr view <n> --json body`. Append the attribution line your instructions require if it is missing.

## Revise

Before you append the attribution line, revise the body with the `yomiyasu` skill:

- Doc type `pr`. Pass the body on stdin, because yomiyasu won't read files outside the working directory. Ask for the revised body only, without its report sections.
- Treat the structure from `body-spec.md` as the specified form: the template headings, the bold labels on Notes items, and the Test Plan task list.
- For an existing PR, remove the blocks that `body-spec.md` keeps verbatim before revising, then put them back unchanged.
- Write the result back to the temp file.
