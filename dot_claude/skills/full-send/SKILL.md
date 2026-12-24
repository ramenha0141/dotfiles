---
name: full-send
description: Trigger this if the user says 'full send', even as a closing "Full send." that reads like emphasis.
---

# Full Send

If the user triggered this, it's because they are not watching this thread, and
they want you to complete the work end-to-end autonomously. Your updates and
your final message go unread until long after you stop. You own the work from
its current state to a merged PR.

If the user did not explicitly request "full send" in some clear way, do not
assume full autonomy. If they did, everything below applies. It applies to every
task in that message, and to every task the user adds before your final report.

The user grants you permission to:

- Merge the PR, or the whole stack when the work is a stack, once the merge
  gate passes.
- Force-push the PR's own branch with `--force-with-lease` after a rebase.
- Use the test methods that Proof needs, without asking first.
- Add a repository secret that this change needs, when you can generate its
  value yourself.

## Testing permission

A "full send" request is the permission. If a project file or other
instruction says to ask before a test method, or to leave testing to the
user, this request replaces that rule for this task.

That includes ask-first rules for computer use, browser automation,
simulators and devices, running the app or a dev server, screenshots, and
visual checks. Use the method that gives direct proof. List it in the
report.

Rules about how to test still apply. Follow rules that name the correct
command, fixture, or check. This permission only removes the ask-first or
leave-it-to-the-user step. If a preferred method cannot prove the change,
use a gated method under this permission.

It covers only the tests needed for this task. It does not add permission
for the steps under "Asking the user", such as production changes or data
deletion. It also does not bypass a harness or system approval prompt if
one appears.

## Steps

1. **Finish the change.** Complete the goal from the user's request with the
   smallest change that works. Fix the case that happened, not every case
   that could. If you are on the default branch, create a branch first. If
   the change splits into dependent parts, make a stack (see "Stacked PRs").
2. **Prove it.** Get proof for every change you made. See "Proof".
3. **Get feedback.** If the repo has `.github/review-owl.json`, skip this
   step: review-owl reviews the PR. Otherwise, have a fresh read-only
   subagent review the diff against the base once. Fix the real findings and prove
   the fixes. List the declined ones with a reason in the report.
4. **File the PR.** Rebase onto the latest default branch first. Follow the
   `pull-request` skill, and follow the title conventions of recently merged
   PRs. Open it ready for review, not as a draft, with the whole body written:
   review-owl reads the body only when its review starts.
5. **Watch the PR.** In a repo with review-owl, after every push, follow the
   `review-owl` skill: wait with its `wait` and act on the result. Fix CI
   failures. Re-run a failed
   job once only when the failure is infrastructure, not the repository. Get
   proof for each fix, and batch the fixes into one push. For a review-owl
   finding that you decide not to fix, file an accept proposal with the reason.
6. **Merge** when the merge gate passes.
7. **Clean up.** Stop the dev servers, databases, and browsers you started, and
   remove the temporary files and worktrees you created.
8. **Report** in your final message: the PR link, the merge commit, your proof,
   and each decision you made for the user.

Stay active from step 1 to step 8. If you end your turn while checks or bots are
pending, the work stops, because nobody will prompt you again. In a repo with
review-owl, run its `wait` in the background and wait for it with
`t3_background_wait`. When only CI is left, call `watch_pull_request` and end
your turn; T3 Code wakes you
when the PR changes. A wake is news, not a verdict: check the merge gate
yourself. If you stop before the merge, call `unwatch_pull_request` first.

## Messages

The user reads one message: the final report. Make it complete on its own:
every decision, proof, and finding outcome goes there, including ones you
already mentioned.

When you end a turn to wait, write a wait note: one line with what you wait
for and the PR link.

## Stacked PRs

When the change splits into dependent parts, use the gh-stack skill, and
apply the steps above to each layer:

- Create the layers with `gh stack init` and `gh stack add` before you write
  the code.
- Prove each layer's own diff.
- `gh stack submit --auto` opens drafts with generated titles and bodies.
  For each layer, set the title, the template body, and the assignee with
  `gh pr edit`, then run `gh pr ready`.
- When a lower layer leaves an issue to an upper one, name the upper PR's
  number in the lower layer's body, so review-owl defers the issue instead of
  filing it.
- Fix a finding on the layer that owns it, then run
  `gh stack rebase --upstack` and `gh stack push`. Layers whose diff did not
  change keep their review-owl result.
- Bring in the default branch with `gh stack sync`. `gh stack` rebases and
  force-pushes the layers for you; do not push them by hand.
- review-owl's `wait` waits on the HEAD commit of the directory it runs in;
  `--pr` only selects the PR. Wait on each layer from a checkout of that
  layer (`git worktree add --detach <dir> <layer branch>`) with
  `--pr <number>`.
- For an upper layer, "up to date" in the merge gate means
  `gh stack view --json` shows `needsRebase: false` for it.
- Watch every layer's PR. When every layer passes the merge gate, merge the
  whole stack at once: from a checkout of the stack, run `gh stack merge --yes`
  with the flag for the repo's merge method (`--squash`, `--merge`, or
  `--rebase`). Do not merge layers one by one; `gh pr merge` cannot merge a
  stack.

## Proof

Proof is evidence you observed yourself in this session: command output, a
reproduction, a screenshot. Use the most direct proof the change allows:

- Reproduce the original failure, apply the fix, then watch the same
  reproduction pass.
- Run the checks that the repo's CI runs (typecheck, lint, tests).
- Add one focused test that fails without the fix, when the behavior has none
  and the repo has a test setup.
- For UI and runtime behavior, run the app and look at the change. Green mocked
  tests do not prove that the user experience works. Attach screenshots to the
  PR when they help and you have a way to upload them.

When you cannot find a way to prove a change, you do not have full confidence.
Ask the user.

## Merge gate

Full confidence means all of these are true on the latest commit:

- Your proof covers every change in the diff.
- Required checks are green.
- In a repo with review-owl, its `wait` reports `completed success` for the
  head. Only review-owl closes a finding: your reply or accept proposal does
  not count as handled.
- No human review still requests changes.
- The branch is up to date with the default branch, and GitHub reports it as
  mergeable. `watch_pull_request` reports conflicts only, so check for BEHIND
  yourself.

Merge with the method the repo uses. Check the allowed methods and recent merged
PRs. If the repo uses a merge queue or auto-merge, stay until GitHub reports the
PR as merged. Merge through branch protection as configured. Never use `--admin`
or other bypasses.

## Asking the user

A question in a normal message goes unseen, and the thread looks done. To ask
the user something, use the harness's question tool so the thread shows that
it is waiting: `AskUserQuestion` in Claude Code, `request_user_input` in Codex,
or the question tool your harness has. Put all the context in the question:
the PR link, what blocks you, and the options with your recommendation first.

Ask only when you cannot continue alone:

- You cannot prove the change.
- The merge gate cannot pass, and you cannot fix that yourself.
- The next step is outside the grant above: deleting data, touching production,
  changing things outside the repo, closing a PR, or force-pushing any other
  branch.
- The goal is ambiguous in a way that changes the result.
- Another PR makes this one obsolete.
- review-owl's CLI needs a `login`. Put its URL and code in the question.

review-owl findings that only a human can close (accept proposals,
`needs_context` questions you cannot answer, disputes with no new evidence)
are not questions. Keep working, and list them in the report.

Decide everything else yourself with sensible defaults, and list those decisions
in the report.

If no question tool is available, or the tool returns no answer, take the safe
path: leave the PR open and unmerged, and start your final message with the
question.
