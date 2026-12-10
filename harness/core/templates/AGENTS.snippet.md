## Agent harness

This project uses the shared agent harness installed in `harness/` (version in `harness/harness.json`). Follow [Working with agents](harness/core/README.md) and [Common sense](harness/core/COMMON_SENSE.md); a small task runs in [light mode](harness/core/README.md#light-mode). The plan format is [harness/core/PLAN_FORMAT.md](harness/core/PLAN_FORMAT.md).

The session the owner gives a task to is its lead (the orchestrator), unless the owner names another: it plans the task, proposes executors and reviewers with their models and expected quota, starts them once the owner has agreed (an agreed delegation covers the whole task; a light task needs no proposal) and accepts their work. After a handover the successor is the lead. Executors and reviewers work from their brief.

Delegate through your environment's mechanism that tracks child sessions, using the adapter for your environment: [adapters](harness/adapters/README.md). Do not start a worker as an independent foreground process.

Files under `harness/` are shared across projects. Do not edit them as project code: a change there is a lesson for the harness. Record process lessons in `harness/LESSONS.local.md` and model runs with `harness/registry/add-run.mjs`. When the owner asks to update the harness or to return lessons, follow [harness/core/HARNESS_UPDATE.md](harness/core/HARNESS_UPDATE.md). Domain rules, permissions, data policy and connectors stay in this file and the project's `docs/`.

Communicate with the owner in <language>.
