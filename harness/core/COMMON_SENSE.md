# Common sense

These rules were collected from mistakes in real runs. They always apply, even if the brief is silent about them. The underlying cases are in [LESSONS.md](../LESSONS.md).

- **Check the start condition against the plan, not the handoff.** Before starting the next task or stage, find the condition in the stage file that opens it and confirm it is met. "Postponed" in a handoff does not mean the owner agreed to move it. Open items stay in the stage until the owner explicitly decides.
- **Restate an ambiguous command in one line.** On "follow the plan", "next", "we can continue", name the task from the plan you are about to start and its start condition. If the condition is not met, say so instead of starting something else.
- **The owner chooses the executor if the plan says so.** The lead proposes a candidate with a reason and does not assign itself or its own model by default.
- **Before arguing with what the owner sees, check the source.** If a board or tree shows something different from the plan file, find out which copy the view reads. After changing a mod or tool configuration, reload it: many read their config only at start.
- **Clean up after the task.** When a branch merges, its lead removes the task's worktrees, branches, terminals, scratch files, briefs, prompts and drafts on every machine, and updates or retires the handoffs the merge made stale, in the same step, not later. Old plans in ignored folders, old clones, worktrees and handoffs that contradict the merged state are found by agents and taken as current tasks, and they cost the owner's trust in the plan. **Do not delete acceptance evidence without the owner's decision.**
- **Edit files and commit in separate commands.** A commit hook that checks the subject may read the first line of a combined command (an edit script in a heredoc followed by `git commit`) as the subject. Pass a long message or PR body from a file.
- **Stop what you started.** After the task, stop the build daemons, device bridges, local servers and emulators it started. They lock folders and load the machine.
- **Child agents run without MCP.** Connect a specific server only for an agreed action, as the adapter describes.
- **Findings outside your task go to their owner, not into your diff.** A stale path in another plan, a machine configuration or another project's file is reported to whoever owns it: the project's lead if the plan or `AGENTS.md` names one for this machine, otherwise the owner. Without a named lead, listing the finding with its file and line in your report is enough; do not look for a lead to message.
- **Give a fallback address for the report.** The lead's address may change after a restart or session recovery. Name the report file in the brief as the fallback channel and say the lead's address must be re-checked.
- **Check quota before you launch.** Read the remaining quota of the subscription and account the run will use. A single strong-model run can take a large share of a small plan's weekly limit.
- **Heavy work only after measuring.** Until the acceptable load of a machine is measured, run only short trial tasks on it.
