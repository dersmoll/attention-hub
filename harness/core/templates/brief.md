# Brief · <TASK-ID> · <short result>

Copy the parts you need. The brief must be self-contained for a new session and short for a session that already has the context.

- **Stage, task and result.** Link to the active stage file and the task ID. What must be ready, for whom, and who accepts it.
- **Role and report route.** Assigned role, the orchestrator's session address (re-check it before reporting; the report file is the fallback channel), required session capabilities. Whether re-delegation is allowed.
- **Working set.** Absolute worktree path, branch, base SHA, significant uncommitted changes.
- **Context.** The project's `AGENTS.md` and links to the specific contract, handoff or code area.
- **MCP.** None by default. If a connector is needed: server, source or environment, allowed action and when it is needed.
- **Limits.** Files and actions in scope. Allowed environment. Who holds a shared resource and how a handover is confirmed.
- **Acceptance.** For parallel executors, a shared example of expected behaviour. The simplest check sufficient for this result and the evidence format.
- **Return.** Path to the report and evidence per project rules. Report on completion, on a blocker, or when a decision is needed.
- **Progress.** For a task with several stages: a progress file the worker updates after each stage (done, verified, next step), so a retry or a successor resumes from it.
