# PR body spec

Goal: the body is a map of the PR, not a record of it. A reviewer reads it in one minute to learn what changed, why, and where to look. The diff carries the details.

## Template

Use the repository's own template if one exists (`.github/PULL_REQUEST_TEMPLATE.md`, `.github/pull_request_template.md`, or `.github/PULL_REQUEST_TEMPLATE/`). Otherwise use `template.md` next to this file. Ignore every other heading scheme, such as `## Why` or `## Verification`.

Keep the template's headings verbatim. Delete its HTML comments.

## Rules

- Write in Japanese, in the plain form (だ・である調) throughout.
- Open Background with one or two sentences: what the PR does and its headline effect, with a number when one exists.
- In Key Changes, list only what a reviewer needs to know before opening the diff. Fold mechanical changes (renames, test updates, generated files) into one bullet or omit them. Aim for at most 7 bullets.
- Group Key Changes by area (package, screen, or module) with nested bullets. One change per bullet. State the behavior first, then the symbol.
- Give a file path only when the symbol alone does not locate the change.
- Use a table to compare values: before and after, estimates, measurements.
- Notes holds only what a reviewer must act on or would likely ask about. Start each item with a bold label, such as **Deploy** or **Unverified**. Mention a rejected alternative only when a reviewer would likely propose it. Omit Notes if it is empty.
- Test Plan is a task list. Check `[x]` what was done and say what passed. Leave `[ ]` for checks that remain.
- Use only facts you verified in this work or found in the existing body. Label estimates as estimates.
- Write complete, concise sentences: 「〜する」, not 「〜するように変更した」.
- Describe the final state. Do not narrate review rounds or the order of the work.
- Keep these blocks verbatim: `<!-- pr-ui-screenshots:start ... -->` through `<!-- pr-ui-screenshots:end -->`, the `🤖 Generated with ...` line, and bot footers such as `<!-- codesmith:footer -->`.
