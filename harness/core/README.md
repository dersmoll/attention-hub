# Working with agents

One page for the lead. It sets goals, limits and acceptance; how to work inside them is up to you and your client. Commands for your environment are in its [adapter](../adapters/README.md). Permissions, data rules and connectors are in the project's `AGENTS.md`.

On demand: [plan format](PLAN_FORMAT.md) · [handover and context](CONTINUITY.md) · [common sense](COMMON_SENSE.md) · [work while the owner is away](PROACTIVE.md) · [harness updates](HARNESS_UPDATE.md) · [templates](templates/)

## Light mode

A task is light when one session can finish it in about 30 minutes, one check proves it, it needs no new permission or external action, and nothing waits on it. State the task and the check in one line, work on a branch, run the check, report the evidence. No plan entry, independent review or handoff. Leave light mode when the task grows a second area, an unexplained failure or an owner's decision.

## Roles

- **Lead (orchestrator).** The session the owner gives the task to, and its successor after a handover. Owns the result: scope, criteria, executors, acceptance. Registers with the adapter's `lead` action, so that quota and context alerts reach it.
- **Executor.** Does the agreed work, keeps the evidence, reports. Delegates further only with permission.
- **Reviewer.** Another session that checks a defined part against the criteria.

A model name or a terminal grants no rights. A session without the access it needs says what is blocked.

## How the lead runs a stage

Drive the agreed task to a result without asking about technical choices. An approval holds for the whole task, in the same environment. Bring the owner product choices, scope changes, costs and external actions beyond the agreed limits, each with a recommendation and one concrete question.

- Start from the plan, not from the handoff: check the task's start condition in the stage file. "Postponed" in a handoff is not the owner's agreement.
- Open items stay in their stage until the owner moves them, because a stage once started while the previous one was still open. A stage closes when every agreed result has evidence and its acceptor.
- Contradictions between active documents go to the owner. A new or substantially changed global plan gets an independent review, with the owner's approval.
- In the report say what is done, what proves it, what was not checked, and one next step. If that step is already approved, take it.

## Handing over a task

- **The owner approves the team once per task.** "Call helpers" is not that approval: propose who does what, on which model, with the expected quota, and say which items are light. Workers were once started before being proposed, on models the owner would not have paid for.
- **Without approval** you may use the client's own subagents on Sonnet or Haiku for search, reading and small checks. They keep your context small.
- **The cheapest tier that fits.** Main tier by default, the cheap tier for work a script can check, premium for one named decision. Read the quota of the account that will run it first: a run that hits the limit stops without a report. [Routing](../registry/ROUTING.md)
- **Start workers through the adapter**, never as an independent foreground process: it can outlive the task unnoticed, and the run is not recorded.
- **The brief gives the goal, the limits and the check, not the steps.** Use the [template](templates/brief.md). Look up every file, function and flag you name, because a brief from memory sends the worker after things that do not exist.
- **If a script can check the result, write that check before the start** and give it to the worker. Failing lines go back to the worker; do not finish its work through small edits in your own context, unless the task is small and the worker has stalled.
- One write zone per executor, or separate worktrees. One holder at a time for a shared device, database or external action.
- End the turn or use the adapter's `wait`. Do not poll.

## Checking the result

A worker's "succeeded" is a claim. Check the Git state, the test summary and the most significant finding yourself, and keep claims, verified facts and open items apart.

- After a write to content (pages, documents, records) check the whole target: a broken element elsewhere passes a check of the edited part. Compare a design by looking at a picture of each component.
- Run the tests for what changed once and the full suite once at the end. One review round is enough. Do more for a risky change such as a migration, or when evidence conflicts.
- Before a merge, the checks must belong to exactly the commit being merged. Build, simulation and the target environment are three different results.

## Branches and worktrees

- Start from an up-to-date `origin/main`, one branch and worktree per task.
- **Clean up in the same step as the merge**, on every machine: worktrees, branches, terminals, scratch files, briefs and stale handoffs. Agents take leftovers for current tasks.
- **Ask the owner first** before removing unmerged work or acceptance evidence. Copy `logs/<task>/` out before removing its worktree, which deletes it.
- On Windows remove junctions and symbolic links inside a worktree before the worktree: a forced removal follows them and deletes the target, for example the main checkout's dependencies.

## Keeping knowledge

- Working output goes to a folder Git ignores. What another session needs goes into a dated [handoff](templates/handoff.md).
- Process lessons go to `harness/LESSONS.local.md`, domain lessons to the project's docs.
- Every delegated run in a separate session gets a record (`harness/registry/add-run.mjs`): model choices are made from these.
