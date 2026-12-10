# Templates

Copy a template to its place in the project and fill the `<…>` fields. Links inside templates are written for that destination, not for this folder: `AGENTS.snippet.md` goes to the project root (links start with `harness/`), `plan.md` to `plans/plan.md` (`example-01.md` is a placeholder stage file). A link checker run over `harness/` should skip `harness/core/templates/`.

| Template | Destination |
|---|---|
| `AGENTS.snippet.md` | Section of the project `AGENTS.md`; `install` prints it on the first install |
| `plan.md`, `phase.md` | `plans/plan.md` and `plans/<stage>.md` ([plan format](../PLAN_FORMAT.md)) |
| `brief.md`, `report.md` | Task folder in the run journal |
| `handoff.md` | Where the project keeps handoffs |
