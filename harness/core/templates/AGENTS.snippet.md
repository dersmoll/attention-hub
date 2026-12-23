## Agent harness

This project uses the shared agent harness installed in `harness/` (version in `harness/harness.json`). A lead reads one page before it plans or delegates: [Working with agents](harness/core/README.md). Everyone follows [Common sense](harness/core/COMMON_SENSE.md); a small task runs in [light mode](harness/core/README.md#light-mode).

The session the owner gives a task to is its lead (the orchestrator), unless the owner names another: it plans the task, proposes executors and reviewers with their models and expected quota, starts them once the owner has agreed (an agreed delegation covers the whole task; a light task needs no proposal, nor do the client's own subagents on Sonnet or Haiku for search, reading and small checks) and accepts their work. After a handover the successor is the lead. Executors and reviewers work from their brief.

These rules hold even if you read nothing else:

- A worker's "succeeded" is a claim: check the result before you accept it.
- Read the quota of the account before a launch and take the cheapest tier that fits ([routing](harness/registry/ROUTING.md)).
- Start workers in separate sessions only through the [adapter](harness/adapters/README.md) for your environment, so that they are tracked and recorded.
- Unmerged work and acceptance evidence are removed only with the owner's approval; everything else of a task is cleaned up when it merges.
- Hand over to a successor at a clean point instead of asking the owner to compact ([handover](harness/core/CONTINUITY.md)).

Files under `harness/` are shared across projects. Do not edit them as project code: a change there is a lesson for the harness. Record process lessons in `harness/LESSONS.local.md` and model runs with `harness/registry/add-run.mjs`. When the owner asks to update the harness or to return lessons, follow [harness/core/HARNESS_UPDATE.md](harness/core/HARNESS_UPDATE.md). Domain rules, permissions, data policy and connectors stay in this file and the project's `docs/`.

Communicate with the owner in <language>.
