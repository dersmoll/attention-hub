# Updating the harness and returning knowledge

The harness lives in its own repository (the **source**) and is copied into each project as `harness/`. Knowledge moves in two directions: updates go from the source to projects, lessons and run records go from projects to the source. Every step below uses only `git`, `node` (≥ 22) and the project's usual pull-request flow, so any agent in any environment can follow it.

## Find the source clone

1. Read `.agent-harness/source.json` in the user's home directory (`$HOME`, or `%USERPROFILE%` on Windows): `{"path": "<clone>"}`. Every `update-all` run writes it on that machine.
2. If it is missing, look for a clone of `source_url` from `harness/harness.json` next to the project, or ask the owner for its path. If the machine has none, clone `source_url` next to the project, then register the project (below).
3. Check that the clone can reach origin: `git -C <source> ls-remote --exit-code origin HEAD` (`doctor` does the same). On 401 or 403 the machine has no working credential: run `gh auth login`, then `gh auth setup-git`, or ask the owner to. Do not pull, export or push until this passes.
4. The source must be clean and on `main`, up to date: `git -C <source> switch main`, `git -C <source> pull --ff-only`. If it has local changes, stop and report them; never discard them.

## "Update the harness" — get updates into this project

When the owner asks to update the harness or get updates from the repository. Without such a request, projects update once a week at the review in `registry/EXPERIMENTS.md`; the harness also releases a version at most once a week, except for a fix that blocks work.

1. Make sure the project working tree is clean and on an up-to-date default branch. Return local knowledge first if there is any (next section), so nothing waits in the project longer than needed.
2. Update the source clone as above.
3. Check that the source is on `main` (an earlier export may have left it on an `export/...` branch), then run `node <source>/scripts/install.mjs <project-root>`. Adapters and the journal directory come from `harness/harness.json`. The output lists copied, updated and removed files, local edits kept (marked `local` in `harness.json`) and run records removed from `harness/runs.local/` because the source already has them.
4. Run `node harness/scripts/install-check.mjs .`, `node harness/scripts/doctor.mjs .` and the project's own checks. `doctor` looks beyond `harness/`: the source clone and its access to origin, the project registration, pending exports and absolute paths in the environment's local configuration (errors) and state (warnings), for example after a project folder moved. Each finding comes with a `fix:` hint. Add `--live` when the environment is running to check its spaces and tabs too. Report errors to the owner; fix machine-local configuration only with the owner's approval, then reload the environment (the adapter's `reload` action).
5. Commit only `harness/` on a new branch as `[Harness][Update] - <version>` and open a PR following the project's rules. Report the old and new version (`harness/harness.json`), the highlights from `<source>/CHANGELOG.md` and anything kept as `local`.

To update every project on a machine at once, the lead of the harness uses `node <source>/scripts/update-all.mjs --commit` instead; it does steps 3 and 5 for each registered project and never pushes. Register a project once with `node <source>/scripts/update-all.mjs --add <project-root>`.

## Record a model run

After accepting or rejecting a delegated run, write the acceptance record (fields in [registry/README.md](../registry/README.md) of the source; class, client, requested model and effort, outcome, wall time, interventions, cost or quota, quality) to a temporary JSON file and run:

```
node harness/registry/add-run.mjs --accept <acceptance.json>
```

The record is validated (no machine paths, no secrets, relative evidence path) and saved in `harness/runs.local/<year>/<run_id>.json`. Commit it with the project's work. Evidence stays in the project; only the record travels.

## "Return lessons" — send knowledge back to the source

When the owner asks to return lessons or statistics, or when an update is about to start and `harness/LESSONS.local.md` or `harness/runs.local/` has new entries:

1. Update the source clone as above.
2. Run `node <source>/scripts/export.mjs <project-root>`. It creates a branch `export/<project>/<time>` in the source with: files under `harness/` edited in the project, new entries of `harness/LESSONS.local.md` appended to `LESSONS.md`, new run records added to `registry/runs/`, and the generated block of `registry/recommendations.md` refreshed. The canonical heading `### <project>-<YYYYMMDD>-<n> · <title>` is preferred. The export also accepts a dated bullet (`- YYYY-MM-DD · text`, one lesson up to the next blank line) and any other `###` heading, and gives them a generated ID `<project>-<YYYYMMDD>-x<hash>`: the hash covers project, date and the full lesson text (inner whitespace counts; line endings and trailing spaces do not), so a repeated export adds nothing and moving an entry in the file changes nothing. The date is the entry's own (the bullet's date, else the first ISO date in the entry), otherwise `00000000`. Lines inside code fences never split a lesson. A free heading keeps its full original text in a `Title: ...` line at the start of the exported body. Editing a lesson that was already exported changes its ID, so the edited text is exported again; fix such a lesson in `LESSONS.md` instead. Records already in the registry are skipped; invalid ones are listed and stop the export. A local-only install (a work repository, `"local_only": true` in `harness.json`) is refused: return its lessons only after rewriting them without client names, people and internal paths, with `--allow-local-only` and the owner's approval.
3. Read the export output: fix machine paths, secrets, failed tests or merge conflicts on that branch before going on.
4. Push the branch and open a PR in the source, then return the clone to `main`: `git -C <source> switch main`. Whoever may merge in the source (by default the owner, unless the source's rules delegate it) reviews and merges. Run records with the same `run_id` but different content are reported as conflicts: compare them and keep the right one by hand.
5. After the merge, run "Update the harness" in the project: the update drops the exported run records from `harness/runs.local/`. Remove the exported entries from `harness/LESSONS.local.md` in the same update commit.

Other projects receive the new lessons, recommendations and rules with their next update.
