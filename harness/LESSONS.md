# Lessons

Checked lessons about the process, collected from real runs in the owner's projects. Each entry has an ID, the source project, the observation, the evidence and how to apply it. When a lesson changes the way of working, the rule goes into `core/` and the entry links to it.

Projects add entries at the end of `harness/LESSONS.local.md`; each entry starts with a level-3 heading `### <project>-<YYYYMMDD>-<n> · <title>` (the title is optional). `export` appends new entries here with the source project noted. Domain lessons stay in the project. Model comparisons go to the model registry in the agent-harness repository.

### home-data-20261206-1 · Stage started before the previous one closed

**Observation.** After accepting one task, the lead started tasks of the next stage although the brief opened it only after an autonomous run and a measurement task was still open. The handoff called these items "postponed", and the owner's "we can follow the plan" was read as a command to start the next stage. The lead also assigned executors itself (its own model) where the owner planned to choose together. The owner's plan tree meanwhile read an old worktree, so what the owner saw diverged from `main`.

**Evidence.** Home Data PR #21 closed without merge, executors stopped; plan tab config pointed at `logs/docs-plan`.

**Apply.** [Common sense](core/COMMON_SENSE.md): check start conditions against the plan, restate ambiguous commands, let the owner choose executors, check which copy a view reads, clean up old worktrees.

### home-data-20261206-2 · Small Herdr and tooling facts

- `hc send` pastes text wrapped in `<hc from=…>`; `/exit` in Claude stays text, a shell gets a trailing `</hc>`. Exit Claude with `hc keys <t> ctrl+c` twice.
- `/resume` in Claude shows only sessions of the current folder; sessions from another checkout appear after Ctrl+A in the picker.
- A session's address changed after recovery; a report to the old address returned `finished`.
- Gradle daemons and the adb server of an executor kept its worktree locked after it stopped.
- A commit hook read the first heredoc line in the same command as `git commit` as the subject. Pass a PR body with `--body-file` in a separate command.
- `node --test <dir>` does not work in Node 24; use a glob.

**Apply.** The Herdr adapter (`adapters/herdr.md`), [Common sense](core/COMMON_SENSE.md) "stop what you started".

### home-data-20261202-1 · Orchestrator duplicated the executor's work

**Observation.** Devin ran the build, tests and lint and wrote a report, while the orchestrator in parallel reread the diff, polled the session and repeated the checks.

**Evidence.** 58 tool results in the orchestrator's turn; one request's input grew from about 229k to 285k tokens. One run.

**Apply.** Hand over the brief once, wait with the adapter's `wait`, limit the check of results to the task's criteria. [Handing over a task](core/README.md#handing-over-a-task)

### home-data-20261202-2 · Two kinds of recovery evidence

**Observation.** Restarting the app on a synthetic proof of concept confirmed recovery after the process stopped before the receipt was accepted. A literal cut of the response on the transport was checked with a local fixture. These are two separate pieces of evidence.

**Apply.** In the brief, name the interruption point, the environment and the recovery evidence in advance. In the report, describe the actual scenario and give the artifact hash if the result is used to accept a build.

### home-data-20261202-3 · One brief, one report

**Observation.** A single brief to an existing Devin session produced one summary message and a local report; the orchestrator waited with `hc wait`.

**Apply.** Prefer ending the orchestrator's turn after confirmed delivery for tasks that can run alone, and measure handover and report checking separately.

### home-data-20261206-3 · Fresh child session costs

**Observation.** In a lead-replacement drill, a fresh Claude Opus child session restored the context from a short handoff correctly, but the CLI reported about 194k cache-creation tokens: 221 MCP tool schemas took about 633 KB of compact JSON against a 5.6 KB system prompt.

**Apply.** Start children without MCP ([Continuity](core/CONTINUITY.md#session-context-and-cost)); compare telemetry on the next run.

### home-data-20261206-4 · Small plan, big review cost

**Observation.** One read-only design review on Antigravity · Gemini 4 Hydrogen High (about 2 minutes) used 18% of the weekly quota of a Gemini Plus subscription.

**Apply.** [Common sense](core/COMMON_SENSE.md): check quota before launching; prefer cheaper configurations for bounded tasks on small plans.
