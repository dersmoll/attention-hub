# Adapters

The core names actions; an adapter says how to perform them in one environment. A project installs the adapters it uses (`install --adapter <name>`).

## Which environment am I in

Check the signs in this order. The first match wins. Without a match, use `subagents`.

| Order | Sign | Adapter |
|---|---|---|
| 1 | `ORCA_APP_VERSION` is set (Orca chats and terminals) | `orca.md` |
| 2 | No sign | `subagents.md` |

Only the adapters chosen at install are present in a project. If the environment is detected but its adapter is not installed, say so and stop delegating; do not improvise.

The adapter covers delegated work in separate sessions. The client's own subagents that a lead may use without approval ([core](../core/README.md#handing-over-a-task)) are called with the client's tool in any environment and need no run record.

## Actions

| Action | Required | Meaning | If the environment lacks it |
|---|---|---|---|
| `spawn` | yes | Start a child session with a brief, bound to the parent, labelled with task and run | Delegation is blocked; the lead tells the owner |
| `read` | yes | Get the result: the report file is the primary channel | — |
| `journal` | yes | Who writes `run.json` and where | The orchestrator writes it by hand from the template in [PLAN_FORMAT](../core/PLAN_FORMAT.md#run-journal) |
| `mcp` | yes | Start without MCP; connect one server for an agreed action | Describe what is inherited. If the project forbids MCP for the task class, `spawn` is blocked for it; otherwise allowed with `mcp` recorded in `run.json` |
| `quota` | yes | How to read the remaining quota of the target subscription and account | Ask the owner or use the client's own status line |
| `wait` | no | Wait for completion, a blocker or a message without polling | Wait within the turn, or end the turn and come back for the report |
| `address`, `send` | no | Own and parent address; message an existing session | Fallback: the report file named in the brief |
| `stop` | no | Stop the session and the processes it left | The session ends with the parent's turn |
| `reload` | no | Reload the environment's window or extensions after their configuration changed, keeping sessions alive | Ask the owner to restart the window |

Each adapter records what was verified, when, and with which client versions.

## Doctor

An adapter may ship `scripts/<adapter>/doctor-configs.mjs` for `harness/scripts/doctor.mjs`:

- `configFiles({ home })` lists machine-local files to scan, each `{ path, kind, level, fix, paths }`. `kind: 'config'` (default) is configuration the owner or an agent edits: a missing path is an error. `kind: 'state'` is what the environment rewrites itself (open views, recent folders, kept sessions): a missing path is a warning. `level` overrides either, e.g. `info` for harmless history. `fix` is a one-line hint for the report. `paths(json)` picks the paths to check, as strings or `{ path, note, fix }` when a finding needs its own context (which session, which command clears it); without it every absolute path in the file is checked.
- `liveCheck({ configs, home })`, optional, runs with `doctor --live`: compares the parsed configuration files and the environment's state with the running environment. If the environment is not running or has no window (headless), it returns an `info` note instead of failing.
