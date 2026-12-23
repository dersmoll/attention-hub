# Adapter · Orca

Orca starts and tracks workers, and wakes the lead when one reports. Exact syntax: `orca skills get orchestration` and `orca <command> --help`, both matched to the installed version. Details and rare cases: [scripts/orca/README.md](../scripts/orca/README.md).

## Actions

| Action | How |
|---|---|
| sign | `ORCA_APP_VERSION` is set. |
| `lead` | `node harness/scripts/orca/lead.mjs register [--task <id>]` from the lead's chat, when taking a task and after a rollover. Usage alerts go to the registered session. |
| `address` | A chat: `ORCA_AGENT_SESSION_ID`; a terminal: `ORCA_TERMINAL_HANDLE`. A worker is addressed by its dispatch, `dispatch:<id>`, which changes with every follow-up. `orca orchestration worker-list` lists them. |
| `quota` | `node <source>/scripts/watch.mjs` prints every Codex account with its level; `<source>` is in `~/.agent-harness/source.json`. Claude: `/usage` in the client. Devin: its TUI header. |
| `spawn` | Through `record-run.mjs` (below), not `orca orchestration worker-start` directly: Orca writes no run record, and the journal once stayed empty for eight days. |
| `send` | `record-run.mjs follow-up` for new work for a settled worker. `orca orchestration send --to dispatch:<id> --subject "…" --body-file <file>` for a message, with `--interrupt` to stop a busy turn. `orca orchestration reply --id <msg>` answers an `ask`. Not `orca terminal send`: Orca refuses it while the agent shows a prompt. |
| `wait` | End the turn. Orca wakes the lead with `worker_done` or an `escalation` (`needs-input`, `lost`, `exited`). No polling. |
| `read` | The report file from the brief and the `worker_done` body. `orca orchestration worker-read --dispatch <id>` is for diagnosis: it clips long answers. |
| `journal` | Written by `record-run.mjs`. After `worker_done` run its `finish`, fill the fields only you can judge and run the `add-run.mjs` command it prints. |
| `mcp` | Orca passes the client's own MCP servers. How to start a client without them: [Sessions without MCP](../scripts/orca/README.md#sessions-without-mcp). |
| `rollover` | Write the handoff, then `node harness/scripts/orca/rollover.mjs --handoff <file> --model <id> [--effort <level>] [--agent <id>]`, and stop. It needs the handoff's `**Agreed delegation:**` and `**Next step:**` lines and launches a successor once. If the result is unclear, check `orca agent list` before anything else: a blind retry once gave two successors. A late change goes to the successor with `orca agent send <session> "<text>"`. The successor binds the Run with `orca orchestration run-use --id <run_id>`. |
| `stop` | `orca orchestration worker-stop --dispatch <id>`; a settled worker closes by itself. A terminal you created: `orca terminal close --terminal <handle>`. A worktree: copy its `logs/<task>/` out, then `orca worktree rm --worktree path:<wt> [--delete-branch]`. |
| `reload` | `orca plugin restart <key>`, `orca extension reload <id>`. Only the owner restarts the window; terminals survive it. |

## Starting and recording a worker

```
node harness/scripts/orca/record-run.mjs [--role executor|reviewer|consult] [--no-plan] [--mcp none|per-client|explicit --mcp-servers <a,b>] --class <task-class> --tier cheap|main|premium [--reason <text>] [--account <alias>] <plan-root> <task-id> <machine> <agent> <model-or-unknown> -- --spec-file <brief> --agent <id> --model <id> --effort <level> --worktree <current|new-child --name <n>>
node harness/scripts/orca/record-run.mjs follow-up <plan-root> <task-id> <run-id> -- --to dispatch:<id> --subject "…" --body-file <file>
node harness/scripts/orca/record-run.mjs finish <plan-root> <task-id> <run-id>
node harness/scripts/orca/record-run.mjs sweep <plan-root>
```

- It runs Orca once, never retries, and says what is missing or refused. It refuses a cheap-tier reviewer and an exhausted Codex account ("stop" level); `--quota-override "<why>"` starts anyway. For Claude and for another machine it only reminds you to read the quota yourself.
- An executor's task must be `active` in the plan and assigned to `<machine>`; `--no-plan` is for a light task.
- `sweep` finishes open runs and names workers started without a record.
- A model Orca cannot select (Devin) or special client flags: create the terminal with `orca terminal create`, then pass `--terminal <handle>` instead of `--agent`.
- A paired machine: `--on <server>`, not `--environment`. [Another machine](../scripts/orca/README.md#another-machine)
- Orca worktrees are under `~/orca/workspaces`, outside the clients' trusted folders. Trust the folder in the client first: a worker stops at the trust prompt, and an agent may not answer it.
- A reviewer must be allowed to run shell commands for Orca's protocol. "Read-only" means no file edits; check `git status` afterwards.
