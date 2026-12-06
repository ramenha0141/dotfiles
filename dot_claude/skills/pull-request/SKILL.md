---
name: pull-request
description: Use when creating or updating a GitHub pull request (gh pr create, gh pr edit, gh stack submit, or a push to a branch that has a PR), when rewriting a PR description, or when adding before/after UI screenshots to a PR.
---

# Pull request

`SKILL_DIR` is the folder that holds this file. In a stack, check out each layer that has a PR and run these steps there.

1. Push the branch.
2. Start the body delegate (below) and don't wait for it. Skip this step for an existing PR unless the user asked for a new body or the new commits make the body wrong.
3. If the diff changes what renders (components, styles, templates, icons, UI copy, doc-site pages), run steps 1-6 of `screenshots.md` while the delegate works.
4. Apply the body:
   - Existing PR: `gh pr edit <n> --body-file <file>` if you have a new body, then step 7 of `screenshots.md` if you have pairs.
   - New PR with pairs: step 7 of `screenshots.md` creates it.
   - New PR without pairs: `gh pr create --base <base> --title <title> --assignee @me --body-file <file>`.

## Body

1. Write a temp facts file as notes: why, changes, numbers, checks and results, unverified items, deploy notes, and rejected alternatives.
2. Start `delegate_task` with target `{"providerInstanceId": "antigravity", "model": "gemini-4-neon", "options": {"thought_level": "high"}}` and this task:

   ```
   Read <SKILL_DIR>/body-spec.md. Write a PR body in <language of the repo's PRs> for the repo at <repo path>, base <base ref>, from the facts in <facts file>. [For an existing PR: rewrite its body from `gh pr view <n> --json body`.] Write it to <out file>. Do not edit the repo or the PR.
   ```

3. Check each fact in the result against your facts file. Append the attribution line your instructions require if it is missing.

Without `delegate_task`, write the body yourself by following `body-spec.md`.
