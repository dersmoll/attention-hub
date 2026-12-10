# Adapter · Herdr

Herdr Desktop with the `hc` CLI. `herdr-app` controls what is visible in the window; `hc` starts sessions and exchanges messages. The exact syntax is in `hc --skill` and `hc <command> --help`.

Verified on the owner's main PC: ORG-02, OPS-01 (2026-12), HAR-01.1 (2026-12-06, hc 0.1.23+).

## Actions

| Action | How |
|---|---|
| `address` | Your own address is `$HC_TERMINAL_ID`. Others: `hc ls --table`, `hc get <terminal>`. Remote machines use `machine/tN`. An address changes after session recovery (`t3n` became `t3p`), so re-check before reporting and give the report file as fallback. |
| `spawn` | Check `hc templates`. Start with `hc run --bg --parent $HC_TERMINAL_ID --cwd <worktree> --name <name> --label task=<TASK-ID> --label run=<run-id> -- <program> [args]`. Pass the task at launch if the client supports it. Add `--outlive-parent` if the child must survive the parent session; `--no-notify` if the project's profile wants quiet mode. For a task in the plan use `harness/scripts/herdr/run-task.mjs`, which verifies the launch and writes `run.json`. |
| `send` | `hc send <terminal> "…"`, then confirm delivery. If a launch reports `first_message.sent=false` or the send did not confirm the start, check the session's state and input first. `hc send` pastes text wrapped in `<hc from=…>`, so slash commands like `/exit` stay as text and a shell receives a trailing `</hc>`. To exit Claude, send `hc keys <t> ctrl+c` twice. |
| `wait` | `hc wait <terminal>` for one session, `hc wait --children all` for all children of the current session. One wait per tool call; no polling, no `sleep`, no loops. On `reason: message` wait for the incoming message after the tool returns. After a timeout a separate wait call is fine. |
| `read` | The report file from the brief. `hc read <terminal>` only for diagnosis. |
| `stop` | End the client normally; otherwise `hc keys <t> ctrl+c`. Also stop build daemons, device bridges and servers the session started. |
| `journal` | `run-task.mjs` is the only automatic writer of `run.json` in `<journal_dir>/<task-id>/<run-id>/`. The orchestrator records acceptance in the stage file. |
| `quota` | The `subscription-usage` mod shows plan limits in the Herdr window. Per client, see the registry catalog (`agy usage` for Antigravity). |
| `reload` | `herdr-app do app.restart` restarts the window and reloads every mod; terminals in `hc` keep running. Needs a desktop session: on a headless machine (`herdr-app check` says "cannot open windows while headless") ask the owner to restart Herdr there. Verified with herdr-app 0.1.20. |

## Starting a plan task

```
node harness/scripts/herdr/run-task.mjs [--role executor|reviewer|consult] [--quiet] \
  <plan-root> <task-id> <machine> <cwd> <agent> <model-or-unknown> -- <program> [args]
```

- The task must be assigned to `<machine>` in the plan. Its state must be `active` for an executor, or `active` or `review` for a reviewer or consult.
- `--quiet` passes `--no-notify` to `hc run`, if the project's profile wants quiet mode.
- The script adds `--strict-mcp-config` for Claude.
- It verifies the new terminal's parent, name and labels, then writes `run.json` and the `runs.json` index under `journal_dir` from `harness/harness.json`. Without a manifest it uses `logs/herdr`.
- Environment:
  - `PLAN_PROFILE_ID` (or legacy `HERDR_PLAN_PROFILE_ID`) puts the journal under `profiles/<id>/`.
  - `PLAN_PATH` (or legacy `HERDR_PLAN_PATH`) points to a non-default plan file.

## Without MCP, read-only

Verified 2026-12-06 on Windows:

- **Claude Code.** `claude -p --strict-mcp-config --allowedTools Read Grep Glob --disallowedTools Bash Write Edit WebFetch WebSearch`. The tracker adds `--strict-mcp-config` to every Claude child it launches; connect a server explicitly with `--mcp-config` only for the agreed action. Add `--output-format json` when the run record needs the confirmed model and token usage.
- **Devin.** No per-session MCP switch. Put `.devin/mcp_config.local.json` in the working directory with `"disabled": true` for every user-level server (copy names from `devin mcp list`), and add `.devin/` to `.git/info/exclude`. `devin mcp disable --scope local` does not disable user-level servers. `devin -p --permission-mode normal` reads anywhere and rejects writes; `accept-edits` allows edits inside the working directory. A reviewer in `normal` mode cannot write its report and may stop asking for approval: the brief must say to print the report as the final answer (benchmark series 1: 3 of 4 Devin reviews gave no usable output). Devin prints neither the model nor token counts. `--sandbox` is macOS/Linux only.
- **Antigravity (`agy`).** `agy -p --settings '{"permissions":{"allow":["read_file(*)","list_dir(*)","grep_search(*)","find_by_name(*)"]}}'`. MCP plugin schemas still load, but in headless mode every call outside the allow list is denied, and any denial ends the run with no output. Forbid writes explicitly in the brief.
- **Codex.** `codex exec --ignore-user-config --disable apps --disable plugins -s read-only -c 'approval_policy="never"' -c 'windows.sandbox="elevated"' -m <model> -c model_reasoning_effort=<effort> -o <answer-file> "<prompt>"`. `--ignore-user-config` drops `config.toml` MCP servers, but ChatGPT connectors (Notion, Supabase and others) stay until `--disable apps --disable plugins`. Verify before trusting a `no_mcp` run: an empty `list_mcp_resources` result from a one-line prompt is a quick check only — a server can expose tools while publishing zero resources. A stronger check: ask the model to list every tool name it has; with these flags only built-in tools appear (shell, patch, plan, image viewing and the three MCP resource helpers). `codex mcp list` is not a check: it does not accept `--ignore-user-config` and lists the user-config servers that `exec --ignore-user-config` drops. The model itself must additionally report no connector tools. Project-level `.codex` configuration counts the same as user-level: check with the same working directory the run uses. Without `approval_policy="never"` and the Windows sandbox every shell command asks for approval and the headless run fails. Reading outside the working directory is blocked: put the brief inside the worktree in a folder listed in `.git/info/exclude`. The account is chosen by `CODEX_HOME` (default `~/.codex`). With `-s workspace-write` and the elevated Windows sandbox the agent may not reach the system Node: check in its output that the test command really ran. `codex exec` prints the model and effort in its header and only a total token count.

On Windows, write a wrapper that captures a print-mode client's answer in PowerShell without a `param()` block: an advanced script captures `-p` as a common parameter.

## Plan tab and tree

The Herdr plan tab and the Main Dashboard tree (mods in `dersmoll/herdr-profile`) read the plan through `<project>/harness/scripts/plan/read-plan.mjs` and the journal through `read-journal.mjs` next to it, using the project profile from the local mod configuration. After changing that configuration, reload Herdr (`reload` above): a mod reads its config only at start.

`harness/scripts/doctor.mjs` (list in `scripts/herdr/doctor-configs.mjs`) checks, so a moved project folder shows up before a tab silently breaks:

- configuration, errors: every path in the mod configurations and `shared.json`;
- state, warnings: the working folders of live or kept terminals in herdr-core's `terminals.json`, with the terminal's address and the command that clears it (`hc rm <t>` for a finished terminal: `hc keep --off` accepts only live ones; `hc kill <t>` or `hc keep <t> --off` for a live one);
- state, notes: the `recent` list of closed spaces in `view.json`. It holds folders of every machine, Herdr has no command to drop an entry and the running window rewrites the file, so a stale entry is harmless;
- with `--live`: the space and tab IDs named in configuration are checked against `herdr-app ls`. Missing local IDs are grouped into one warning per file, with each ID's last known name from the terminals' `where` labels when available. Pick those spaces or tabs again in the mod settings. Missing IDs of other machines (`machine/sp…`) get a separate warning per file. Those machines may be offline. Kept finished terminals of closed spaces are reported with `hc rm <t>`, even when their folder exists.

## Customising Herdr

Own mods, layout, theme, settings and `AGENTS.local.md` are versioned in `dersmoll/herdr-profile`. An agent that creates or changes them runs its `export.ps1` in the same task, checks the diff for machine paths and secrets, commits to a branch and opens a PR.
