# Working with agents

This is the shared way to plan work and delegate it to agent sessions. It does not depend on a particular environment. How to start, wait for, address, read, and stop a child session lives in the adapter for your environment (see [adapters](../adapters/README.md)). Each project defines its own permissions, data rules, connectors and where reports are kept.

Also read: [Common sense](COMMON_SENSE.md) · [Continuity, context and cost](CONTINUITY.md) · [Plan format](PLAN_FORMAT.md) · [Proactive work](PROACTIVE.md) · [Templates](templates/)

## Light mode

Most of this document is for stages: work that spans sessions, agents or days. A small task does not need it. A task is **light** when all of these hold: one session can finish it in about 30 minutes, it changes one area with a check that proves it (tests, a build, a visible result), it needs no new permission, external action or data access, and nothing else waits on it.

For a light task:

- State the task and the check in one line, do it on a branch, run the check, and report the result with the evidence. The project's own rules (permissions, data policy, PR flow) still apply.
- Skip the plan entry, stage acceptance, the independent reviewer, the handoff and lead continuity. Record a model run only if you delegated the task to another model.
- A delegated light task gets a self-contained brief: the goal, the files, the check and where to report. The child does not need to read the harness documents.

When the lead proposes executors for several items, it states for each item whether it is light, so a light one is not run with the full stage process.

Leave light mode as soon as the task grows: a second area, a failing check you cannot explain, a decision for the owner, or more than about an hour.

## Roles and capabilities

A role is assigned to a session for a specific task. Unless the owner assigns roles otherwise, the session the owner gives a task to is its orchestrator (the lead); after a handover the successor is the lead. When the environment's adapter has a `lead` action, the lead registers itself when it takes the task and the successor registers again after a handover, so quota and context alerts reach the current lead. Any agent can be an orchestrator, an executor or a reviewer if its session has the required capabilities and agreed permissions. A model name, an app or a terminal grants no rights by itself. If a session lacks access or a tool, the agent reports what exactly is blocked.

| Role | Responsibility |
|---|---|
| Orchestrator | Owns the result, sets scope and criteria, assigns roles, coordinates shared resources, accepts the work and consolidates evidence. |
| Executor | Works in the given environment, performs the agreed actions and checks, keeps the evidence and reports. Re-delegates only with explicit permission. |
| Reviewer | Checks a defined part of the result against the criteria and reports a verdict with evidence. An independent review is assigned to another session. |

Choosing a model for a role is a separate decision based on runs. See the snapshot of [recommendations](../registry/recommendations.md), the [tier and quota rules](../registry/ROUTING.md) and the [client catalog](../registry/catalog.json) installed with the harness.

Delegate through your environment's mechanism that tracks child sessions, as described by its adapter. Do not start a worker as an independent foreground process: the parent cannot see its state, and it can outlive the task unnoticed.

## How the lead runs a stage

At the start and after a handover, open the global plan and the active stage file. Pick an allowed task whose dependencies are done. Its record must say who executes it, who accepts it, and what evidence is needed. For the assigned session record the model or client, the worktree and the session address when known. While the assignment is open, the orchestrator is responsible for choosing the executor.

Drive the agreed task to a result on your own: choose the technical path, fix recoverable errors, continue allowed independent actions. If waiting, keys, repeated checks or deployment delay a visible result, propose a concrete simplification and explain which property it still lets you verify. If the simpler path fits the brief, apply it. For product choices, scope changes, costs, or external actions beyond the agreed limits, bring the owner a recommendation, its consequences, and one concrete decision. An existing approval for the same result and environment holds for the whole task.

For a UI prototype start with the shortest path to a visible demo on synthetic data. A local fixture and an emulator or browser are usually enough to check interaction. Use the real API for server behaviour, a physical device for device properties, signing and publishing for delivery of the chosen version. Group checks around one result. Identify the needed access and owner actions in advance. The project's `AGENTS.md` defines permissions for real data and external operations.

Before changing stage, match every agreed result of the stage with its evidence and its acceptor. Open items stay in the stage until the owner explicitly agrees to move them or change scope. After a subtask, the first recommendation is the next allowed action **in the active stage**. When all criteria of the stage are met, mark acceptance in the plan and check whether the start of the next stage is agreed. To create or substantially change the global plan, involve an independent reviewer from another session, with the owner's approval. The orchestrator checks the findings and records the accepted changes.

Contradictions between active documents are recorded and agreed with the owner, not resolved silently.

## Choosing an executor before the start

Before substantial work, assess risk, size and needed capabilities. If the task has clear limits, a reproducible check and can be delegated, propose an available session or model with lower expected cost. In one sentence explain which part it will do and what the orchestrator will verify. For a very short action, weigh the cost of the brief and acceptance. For ambiguous decisions and high-risk actions keep the decision with the orchestrator and delegate only suitable subtasks.

Before you propose or start an executor, check the remaining quota of the subscription and account it will run on (see the adapter and the [client catalog](../registry/catalog.json) for how). If the quota is low or the run may exhaust it, choose the reserve configuration or another account, and say so.

If delegation is already agreed for this task, hand the brief to the agreed session. If there is no decision yet, propose delegation before starting the full run. When continuing a task, check the previously agreed split of work. Report a change of executor or mode before the start. Approval of delegation does not by itself grant new permissions for external actions.

## Handing over a task

1. The orchestrator records the current worktree, branch, base SHA, required files and the completion criterion. If several agents change code, it splits write zones or uses separate worktrees. For a shared emulator, database or test fixture it agrees on the current holder and how the handover is confirmed. Permissions in the brief rest on the owner's approval.
   - Route: the default executor is the main tier (Sonnet, medium effort). Bounded mechanical work whose result a script can check goes to the cheap tier (Haiku, Luna). See [ROUTING](../registry/ROUTING.md).
   - Consent to delegate is not approval of the team. When the owner says "call helpers" or approves delegation, the lead still proposes who does what and on which models, and waits for that approval.
   - Before the brief goes out, the lead checks every component it names (a file, function or flag) in the code. A brief built from memory sends the agent after something that is not there.
   - When the result can be checked by a script, the lead writes that check with the expected values before the start, and the brief requires the worker to pass it. A failing worker returns the failing lines; the lead sends them back instead of fixing the result in its own context through many small probe and edit cycles.
   - The brief names the files that are expected to be dirty and not the worker's concern, and gives tools that may not be on the worker's `PATH` by full path. A worker in a sandbox may have no Git credentials: the lead prepares a checkout it can read and passes the path.
2. For an existing session, verify its address, state and working directory, then send the brief and confirm delivery. For a new session, start the agent as a child of your session and pass the task at launch if the launcher supports it. Without MCP by default. If the agent must survive the parent session, request that at creation. The exact commands are in the adapter.
3. The agent reports completion, a blocker, or a decision it needs from the orchestrator. A worker that stalls on a small task is finished by the lead, not started again. It leaves the long report and logs in the directory named in the brief and gives a summary and the path in its message. Wait with the adapter's `wait` action. Do not poll and do not loop waits. Read the session output only when the message and status are not enough to diagnose.
4. If the orchestrator's quota is the priority and the task can run on its own, end the turn after confirmed delivery of the brief. State where the agent will send the result, and come back to check in a separate turn. Wait in the same turn if the user needs supervision to the end or the agent needs decisions during the work. After the return, check the report and artifacts against the same working set. For an uncommitted diff the base SHA alone does not identify it: depending on the task compare the list of changed and new files, or their checksum.

## Checking the result

For a local review it is enough to check the Git state, the test summary and the most significant finding in the code or artifact. A worker's "succeeded" is a claim, not acceptance. For a write to content (pages, documents, records) check the whole target, not only the changed section: a tool that mangles escapes or a wrong element elsewhere passes a probe of the edited part. A design comparison looks at a picture of each component, not only at measured numbers. Separate the agent's claims, independently verified facts and open items. Repeat a wider run if evidence conflicts or the acceptance decision needs it. For a release, check evidence against the specific artifact and stay within the agreed release limits. Build, simulation and verification in the target environment are separate results.

The orchestrator may mark results as "agent's claim", "independently verified", "simulated" or "open". For an open item say whether the check was skipped or blocked.

## What to tell the user after a task

The summary orients the user in the project. Say which stage closed, what state it reached and what evidence confirms it. Name one recommended next step, why it comes first and what should exist at its end. If the step is blocked by access, approval or another dependency, say concretely what is needed and from whom. Mention an independent track only when it changes the order of actions.

When the same step is already approved, proceed. When a separate decision is needed, phrase it so the user can answer without rereading the previous session.

## Branches and worktrees

- Start a new task from an up-to-date `origin/main`. The orchestrator binds a branch and a worktree to the task and a write zone to one executor. For a review, read access to its branch and evidence is usually enough.
- Before integration check the base SHA, the size of the diff and the checks for exactly the PR commit. Compare an old worktree with uncommitted changes against `main` by content first; a worktree whose changes are not merged stays until the owner approves its cleanup. A merged one is removed by its lead ([Common sense](COMMON_SENSE.md)).
- Before removing a worktree on Windows, list its junctions and symbolic links (reparse points) and remove the links first: a forced removal follows a junction and deletes the target, for example the main checkout's dependency folder. Workers install their own dependencies instead of linking them.
- If an executor hands an unfinished external action to another, record the last confirmed state of the target and the next allowed action. One executor owns an action at a time.

## Keeping knowledge

- **Current task.** Keep full output and temporary material in a local directory the project ignores in Git. A path in a message must point unambiguously to a file in the agent's worktree or on its machine. The executor's `logs/<task>/` lives in its worktree: copy it out before the worktree is removed, because removing the worktree deletes it.
- **Handover.** If the result is needed in another session or on another machine, write a short dated handoff with evidence, limits and the next step, following the project's rules. [Template](templates/handoff.md)
- **Recurring lesson.** An agent may propose an observation in its report. The orchestrator checks it and records it: process lessons go to `harness/LESSONS.local.md` and return to the harness with `export`; domain lessons stay in the project's docs. Changes to permissions or domain policy belong to the project's documents.
- **Model runs.** Each delegated run produces a record for the model registry: class of task, client, requested and confirmed model, outcome, time, interventions and available cost. Record it with `harness/registry/add-run.mjs`; `export` brings it to the shared registry.
- **Harness updates.** When the owner asks to update the harness or to return lessons, follow [Updating the harness](HARNESS_UPDATE.md).
- **Saving context.** For comparable runs you may record the orchestrator's tool-result count, context size before and after, review effort and time to result. When comparing quota, read the indicator before and after within one window: the final percentage accumulates the whole window. Full transcripts and account data stay local.
