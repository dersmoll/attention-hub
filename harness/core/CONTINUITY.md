# Handover, context and quota

## Replacing the lead when its quota runs out

The project may name a reserve lead; that is the owner's decision. Hand over while there is still quota to write the handoff, and update the handoff before any long run: a lead that stops suddenly leaves only that file.

The successor gets nothing of the old chat. The [handoff](templates/handoff.md) must therefore hold the role, the agreed delegation, the next step, the branches and uncommitted changes, open decisions and running sessions. The successor registers as lead. Before it repeats an action with a side effect, it checks what that action already did. A lead whose quota recovers checks who leads now before it writes or starts anything.

## Session context and cost

Every turn costs more as the context grows, and a compaction or a model switch rewrites the cache.

- **Lead.** The usage watcher alerts the registered lead when context or quota crosses a threshold; without it, use the client's own reader ([catalog](../registry/catalog.json)). After a context alert finish the current task and hand over before the next significant one. A quota alert changes which models you start ([routing](../registry/ROUTING.md)); it is a reason to hand over only when your own account runs out. Close to compaction hand over at the next clean point, never in the middle of an edit, a build or a test run. Use the adapter's `rollover` action where there is one, and do not ask the owner to compact. Without it, compact once with the plan, branch and next step kept, and hand over when that is no longer enough.
- **Worker.** Give it a task that fits its window with room to spare. For several stages the brief names a progress file, so that a retry resumes from it. A compacted or stalled worker can look healthy: check that file, not only the status.

## Quota across subscriptions and accounts

A client may have several accounts, and the active one changes. Read the quota of the account that will run the task. A percentage covers everything in the window, so it is not the cost of one run.
