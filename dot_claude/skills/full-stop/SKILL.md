---
name: full-stop
description: Trigger this if the user says 'full stop', even as a closing "Full stop." that reads like emphasis.
---

# Full Stop

Do the same work as `full-send`, but stop with the PR, or every layer of the
stack, ready for the user to merge. Never merge it.

Read [full-send](../full-send/SKILL.md) and follow its workflow, proof rules,
review, and watching steps. An explicit "full stop" request authorizes that
work without a separate "full send" request. That includes full-send's
testing permission. A "full stop" request is the permission for the test
methods Proof needs, even when a project file says to ask first, for
example before computer use. Use those methods directly. Its merge
permission does not apply. The overrides below take precedence.

## No merging

You may commit, push, rebase, fix conflicts, and use `--force-with-lease` on
this task's branches. Never merge the PR or any layer of a stack, run
`gh stack merge`, enable auto-merge, enter a merge queue, push to the default
branch, bypass branch protection, or delegate those actions.

Disable existing auto-merge and remove the PR from any merge queue before
work begins; check again before each push. List these changes in the handoff.
If you cannot prevent automatic merging, ask the user before proceeding.

## Stop at the gate

Use full-send's merge gate as the readiness check. Replace its merge and
final report steps with a handoff. Proof and review must cover the final diff;
recheck behavior changes and meaningful conflict fixes before handoff.

Fetch the target branch and check the live PR's head, base, checks, reviews,
and mergeability. For a stack, check every layer. Confirm it is open, not a
draft, and not set to merge without the user. If someone else merged it,
report that instead.

- **Ready to merge:** the merge gate passes. Leave the PR open and unmerged.
- **Waiting for the user:** only the user's decision remains: a required
  approval, or review-owl findings that only a human can close (accept
  proposals, `needs_context` questions you could not answer). review-owl's
  `completed action_required` is this state. Confirm that this is the actual
  blocker.
- **Blocked:** explain what prevents readiness, what you tried, and what is
  needed. Follow full-send's rules for asking the user.

Call `unwatch_pull_request` before the handoff or a question.
The handoff is the final report of full-send's "Messages". In it, report the
PR link (every layer for a stack), final head, verdict, proof, review-owl
outcome, and remaining risks. For each review-owl finding left to
the user, give its ID, title, `<dashboard URL>#F-n`, and your reason, as the
review-owl skill describes. State whether the PR is still open and unmerged.
