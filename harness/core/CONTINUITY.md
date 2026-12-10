# Continuity, context and cost

## Replacing the lead when its quota runs out

The project names the primary reserve lead (a decision of the owner, recorded in the project). Before assigning it, check the availability of the model, mode, quota and access to the working tree. Another configuration becomes a reserve only after it has been checked on resuming a task from a handoff. The reserve assignment can change.

- **Planned handover.** When a few percent remain, or the next step may exhaust the quota, propose a replacement right away. Save a handoff before a new long run. The current lead records the stopping point and hands the role to one successor.
- **Sudden stop.** The owner or the assigned reserve opens the last handoff, checks the global plan, the stage file, Git status and the environment's session list. It checks the working tree and child sessions, including those that outlived the parent session. Before repeating an operation with a side effect, it establishes the actual result of that operation.
- **Taking over the role.** The new lead returns a short check of the active task, the available evidence and the first allowed action. It records its assignment in the handoff or stage file and from then on coordinates further changes. The previous lead, after its quota recovers, checks the current assignment before any new write or launch.

The short handoff is updated after each significant intermediate result while the lead is available. It needs the task ID and brief link, branches and SHAs, the state of uncommitted changes, checks, open decisions and permissions, child session addresses with their machine, and the first allowed action. A new lead must be able to resume from it in a new session. To trial a reserve, give it a local synthetic brief with an unfinished run and check whether it restored the context and chose the right action without duplicating work. [Template](templates/handoff.md)

## Session context and cost

At subtask boundaries check context fill and subscription quota separately. A long history can overflow the context, and a fresh launch can spend many input tokens on loaded tools and instructions. In reports on an expensive run, compare plain input, cache reads, cache writes and output from the client's metrics. Mark a tariff-based estimate separately from the actual charge.

Read the context fill with the client's own reader (window, auto-compaction threshold and reader per client in the [client catalog](../registry/catalog.json)). A percentage may be of the model's window or of the compaction threshold, depending on the client and its version; compare tokens with the threshold. Per-turn cost grows with the context, and a compaction or a model switch rewrites the cache, so neither is free.

- **Lead.** Act at a clean point well before automatic compaction (never mid edit set, mid build or mid test run), not when the client forces it. If the same task goes on with the same lead and account, compact with instructions to keep the plan and section, branch and HEAD, commits, uncommitted files, decisions and the next step. If the lead, the task or the account changes, or compaction has already run more than once, write the handoff and start a successor session; pass the plan link, the needed evidence and the first allowed action. Replacing the model or the lead needs a separate reason, such as remaining quota.
- **Worker.** Size its task to fit its window with room to spare. The brief names a progress file the worker updates after each stage (done, verified, next step), so a retry or a successor resumes from it instead of from the start. An environment may show a compacted or stalled worker as healthy; check its progress file, not only its status.

Start a child session without MCP by default. Give it the brief and links to the local sources it needs. When a specific action needs a connector, connect only that server for this task. In the brief, name the server, the source, the action and the moment access is needed. If the need appears mid-work, write a short handoff for a launch with that server. Built-in tools can be disabled separately when unnecessary. After a change, check the context size on the telemetry of the next allowed run.

## Quota across subscriptions and accounts

The same set of subscriptions exists on all of the owner's machines, sometimes with several accounts per client. Before each launch, read the remaining quota of the target subscription and account with the client's command from the [client catalog](../registry/catalog.json). Record the reading before and after in the run record when practical. A percentage of a subscription window is not the cost of one run: it accumulates everything in the window.
