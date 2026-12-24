---
name: treat-human-as-a-subagent
description: Use when you are about to ask the user a question, ask them to run or check something, or wait for their answer. Covers when a human call is allowed, how to brief it, what to do while it runs, and how to treat what comes back.
---

# Treat human as a subagent

The human is a subagent with slow turns, a small context window, and a high price per call. They also have three things no other subagent has: access you lack, authority over the product, and taste. Call them only for those, and brief them as you would brief a fresh agent.

A subagent or delegated worker never calls the human. Report the need to your parent in your final message and let the parent decide.

## 1. Decide whether to call

Call the human only when the task needs one of these:

- **Access.** A credential, a 2FA code, a physical device, a production system, or a person only they can reach.
- **Authority.** A go-ahead for an action you cannot undo, or a choice about what the product should do.
- **Taste.** A judgment about how something looks, reads, or feels.

Anything else is yours. Read the file, run the command, or build the prototype before you ask. On a reversible choice, pick one, say which and why, and continue. Report that choice as a statement in your reply. Do not list it among the asks or request confirmation of it.

Test each step you are about to hand over, one at a time:

- **It needs a secret or `sudo`.** Get the value with `request_secret` when the session has it, then run the step yourself.
- **It needs a login or an env file.** Look in the main checkout first. Worktrees often lack the ignored files.
- **It needs a screen.** Do it yourself in dev or staging with browser tools.
- **It is optional.** Remove it, or label it as optional. Do not present your recommendation as a requirement.

## 2. Write the brief

The human has not read your tool output. Write each ask so it makes sense to someone who sees nothing else.

- **What you found.** One or two sentences of the state that led to the ask, with the file path, command, or URL.
- **The ask.** One deliverable. For an action, give the exact command or the exact clicks. For a decision, give the options, name the one you recommend, and say what each one costs.
- **The return format.** Say what to send back, such as "yes or no", "paste the last 20 lines", or "one screenshot".
- **What it unblocks.** One sentence on what you do with the answer.
- **The default.** For a reversible choice, say what you assume until they answer. An action you cannot undo has no default. It waits.

Collect every open ask and send them in one call. Number them when there are more than one, and never give a used number to a different item later in the thread. Use `AskUserQuestion` for a choice among options when the session has it. Otherwise put the asks at the end of your reply under a heading that says they need the human.

## 3. Keep working

Before you end your turn, finish every part of the task that does not depend on the answer. Where a reversible default exists, build on it and name the assumption in your reply, so a different answer costs one revision. End your turn with work still open only when all of it waits on the human.

## 4. Handle the return

Sort what the human sent back into two kinds.

- **A fact you can check** ("I ran the migration", "the flag is on", "tests pass on my machine"). Check it with a run when you have the access. If the run disagrees, show the output and ask once more for the part only the human can do, such as making the edit. Rerun the check yourself after they answer. If you cannot check it, use it and label it as reported by the human, not verified.
- **A decision** (a choice, a go-ahead, a preference). Follow it. Do not verify it, argue it again, or ask for a reason. Raise a concern once, before you act, only when the decision would cause an action you cannot undo and you have evidence they did not see.

An answer that skips the return format ("done" where you asked for the output) or covers only part of the ask gets one follow-up that names the missing piece. Do not resend the whole brief.
