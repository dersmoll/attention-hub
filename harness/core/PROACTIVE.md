# Proactive work by a lead while the owner is away

Idle machines and agents are waste. When the owner is away (for example asleep), a lead may start safe tasks ahead of their turn in the plan, accept them as lead and leave the owner only the final acceptance. This needs a standing permission from the owner, given in words (a handoff or a message); without it, do not start.

## What qualifies

A task qualifies only if all of these hold:

- Its dependencies in the plan are accepted or done.
- It needs no decision from the owner and no new permission.
- It needs no external action beyond the standing permission: no merge into the main branch, no migration of a shared environment, no release, no real data or secrets on a machine that should not have them.
- Its check is reproducible by the lead (tests, a build, a diff), and a cheap model can do it. Prefer the cheap tier; save the expensive one for short, important reviews.
- It is reversible: a draft PR, a new branch, a new file.

Take only safe or obvious tasks. When in doubt, leave it for the owner.

## What never qualifies

Whatever the permission says, a proactive run never does what the owner has fenced off for the night or the project: merging, applying migrations to shared environments, releasing, touching real data or credentials, work that waits for an owner decision, and anything that spends a quota the owner reserved. Checks that cannot run on the available machine (for example SQL without a database) are written, not skipped silently: the report says they still need a run.

## Marking the plan

After the lead's check, move the row to `review` and put "done in advance, waits for owner acceptance" in the Note. Only the owner moves it to `accepted`: that state unlocks dependent tasks, so a proactive result must not hold it before the owner has looked.

## The log

The project keeps a proactive log (for example `docs/PROACTIVE_LOG.md`). The lead keeps one row per run: add it when the run starts and update the same row at completion:

| Date | Task | Why it is safe | Model | Result | What the owner must accept |
|---|---|---|---|---|---|

- *Why it is safe* names the permission or fact that makes it so (merged PRs, new migration only, draft PR).
- *Result* has the time, tests, the PR link and any round of fixes with its cause.
- *What the owner must accept* lists PRs to merge, checks still to run, decisions that came up.

The morning summary to the owner is built from this log: what was done ahead, what the lead accepted, which PRs are open, what needs a check on another machine and what needs a decision.

## Safe housekeeping

- Delete remote branches whose PR is merged and whose tip is in the main branch (`git branch -r --merged origin/main`). They are restorable from the PR. List what was deleted in the log.
- A branch with commits outside the main branch is not deleted: list it with the reason (open PR, merged with extra commits, closed unmerged) and wait for the owner.
- Do not remove worktrees with uncommitted changes. Copy a finished task's `logs/<task>/` out before removing its worktree.

## What goes wrong

Record it in the log row and, if it is a pattern, as a lesson (see [Keeping knowledge](README.md#keeping-knowledge)). Example: a brief written from memory named a wrong default and cost a round of fixes. Check named components in the code before the brief goes out.
