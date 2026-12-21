# Plan format v1

A project keeps its plan in Markdown and Git. The format works without any agent environment. Plan views read it through `harness/scripts/plan/read-plan.mjs`.

## Files

- `plans/plan.md` — goal, current state, stage order, the stage index and optionally the tracks table. The project README links here.
- `plans/<stage-id>.md` — one file per issued stage: a link back to the plan, the task table, then the brief and evidence as free Markdown.
- A root `plan.md` may redirect to `plans/plan.md` with `<!-- plan-entry:plans/plan.md -->`.

Templates: [plan.md](templates/plan.md), [phase.md](templates/phase.md).

## Markers

| Marker | Where | Meaning |
|---|---|---|
| `<!-- plan-entry:plans/plan.md -->` | root `plan.md` | The real plan is at the given path |
| `<!-- plan-index:v1 active=STAGE-01 -->` … `<!-- /plan-index -->` | `plans/plan.md` | One `- [ID](relative-path)` per line. `active=none` between stages |
| `<!-- plan-phase:v1 phase=STAGE-01 -->` | stage file | The task table follows on the next line |
| `<!-- plan-tracks:v1 -->` | `plans/plan.md` | Optional tracks table follows |

Legacy markers from Home Data (`herdr-plan-entry:`, `herdr-index`, `herdr-plan`, `herdr-tracks`) are still accepted. Mixing legacy and neutral markers in one file is an error. Removing legacy support will be a major version, announced in the harness `CHANGELOG.md`. The version of the harness a project uses is recorded in `harness/harness.json`, not in the plan.

Lines inside fenced code blocks are ignored. Stage files are read only through explicit links in the index, relative to the plan's directory. Links must stay inside the checkout, including symlink targets.

## Task table

```markdown
<!-- plan-phase:v1 phase=DEMO-01 -->
| ID | Title | State | Depends on | Executor | Acceptor | Machine | Branch | Worktree | Brief | Evidence | Note |
|---|---|---|---|---|---|---|---|---|---|---|---|
| DEMO-01.1 | Link check | active | | Executor A | Lead | laptop | test/links | docs-check | #links | | |
| DEMO-01.2 | Accept the index | proposed | DEMO-01.1 | Lead | Owner | main-pc | | | #index | | |
```

The legacy Ukrainian header set is accepted as an alternative: `ID | Назва | Стан | Залежить від | Виконує | Приймає | Машина | Гілка | Worktree | Бриф | Доказ | Примітка`. One table uses one set.

| Column | Rule |
|---|---|
| ID, Title | Immutable ID within the project, e.g. `ORG-02.3`. The title may change. The stage ID comes from the marker. |
| State | One value from the list below. |
| Depends on | Comma-separated full task IDs; empty is allowed. |
| Executor, Acceptor | The responsible executor, or a role before assignment; the person or role accepting. In `active` and `review` a concrete agent is required. |
| Machine, Branch, Worktree | Agreed machine alias, branch, and logical worktree name on that machine. The absolute path comes from a local machine profile. Empty until assigned. |
| Brief, Evidence, Note | Link to the result and acceptance criterion; after acceptance, link to evidence and who accepted. A note records a risk or a decision to move the item. Evidence points only at a tracked file or a PR (a URL), never at the run journal or another path Git ignores: such a link is missing on a clean clone. The reader turns a missing file under `journal_dir` into a warning, not an error; `journal_dir` is a path relative to the checkout root. Any other missing evidence stays an error. |

Grammar: one row per task; exact headers; equal number of cells; no `|` inside cells — move long explanations into the brief. Outside the marked table Markdown is free. Checkboxes and counters are computed from states; there is no separate JSON copy or manual percentage.

## States

`proposed` (candidate), `ready` (can start), `active` (in progress), `review` (being accepted), `accepted`, `blocked`, `paused`.

The usual sequence is ready → active → review → accepted. After findings, review → active. `blocked` needs the reason, who removes it and the next action; `paused` needs the basis and the condition to return. A task with an unaccepted dependency is not shown as ready to start. After a blocker is removed, the orchestrator updates the state explicitly. `accepted` requires an acceptor and evidence. If the owner moves a result, the orchestrator records the decision, the target stage and who owns it.

A stage can be "ready for review" when every agreed result is accepted or has an explicit decision to move it. Moving the global plan forward is the owner's decision. The validator checks duplicate IDs, missing dependencies, cycles, unknown states, required fields and a premature `ready`, and reports file, ID or line. A view keeps the last valid result with an error mark and time.

## Tracks table

```markdown
<!-- plan-tracks:v1 -->
| Track | Next milestone state | Progress | Next milestone and dependency |
|---|---|---|---|
| Web client | proposed | Prototype on fixtures. | Real API after the auth stage. |
```

Legacy header set: `Напрям | Стан наступної віхи | Напрацьовано | Наступна корисна віха й залежність`. The state uses the task states.

## Run journal

Each delegated run gets a record `<journal_dir>/<task-id>/<run-id>/run.json` in a directory the project ignores in Git. `journal_dir` comes from `harness/harness.json` (default `logs/runs`). A per-task `runs.json` lists run IDs. Each file is replaced atomically, `run.json` before the index. A broken or missing index does not prevent showing the task.

```json
{
  "task_id": "DEMO-01.1", "run_id": "example-01", "env": "<env>",
  "machine_alias": "laptop", "agent": "client-a", "requested_model": "model-a", "model": null,
  "role": "executor", "mcp": "none",
  "terminal": "t7", "parent": "t3", "label": "task-example-01", "created_ms": 1800000000000,
  "cwd": "D:/work/demo-docs-check", "started_at": "2027-01-15T08:00:00Z",
  "choice": { "class": "feature", "tier": "main", "model": "model-a", "effort": "medium", "reason": null },
  "outcome": "succeeded", "finished_at": "2027-01-15T08:20:00Z", "report_path": "logs/demo/report.md"
}
```

`choice` (task class, tier, model, effort and the reason for a costly model) is written at the start; `outcome` (what the environment reports: `succeeded` or `failed`, not the registry's acceptance), `finished_at` and the optional `report_path`, `files_modified`, `confirmed` are added when the run settles. A `run-record.draft.json` next to it holds the registry record as far as the run knows it; the orchestrator fills the rest and confirms it with `registry/add-run.mjs`.

`terminal` is the session address in the environment named by `env`; only that environment's adapter verifies a live session. Names stay as above in v1 because existing views check them. The adapter that launched the run is the only automatic writer of `run.json`. The orchestrator records acceptance separately, in the stage file.
