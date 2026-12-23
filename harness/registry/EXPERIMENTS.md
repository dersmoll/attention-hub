# Trying models and keeping the registry current

Read this for an A/B run, a long unattended job, the weekly review or a new model. Everyday routing is in [ROUTING.md](ROUTING.md).

## Long unattended runs

For jobs left running without supervision (overnight generation, parsing, analysis, test runs):

- Use a configuration accepted on the `long-run` benchmark class (see recommendations): main tier by default, cheap tier only for jobs whose result a script can check. Version 1 of the benchmark did not separate the models, so treat the first nights on real jobs as further evaluations and record them.
- Make sure the agent can run the project's toolchain in its mode before leaving it alone: in series 3 non-interactive workspace modes blocked `npm` for Devin and Claude, and Codex's Windows sandbox blocked the system Node.
- Check that the subscription can absorb the whole job: the week must stay under its "Step down" threshold after the expected spend, or the window must reset before the job ends.
- The brief says the agent works unattended: it never stops to ask, records every decision and doubt in its report, updates a progress file after each stage, and does not edit inputs or checks. Set a wall-time cap and an output location the lead checks in the morning.
- Do not start several long runs on the same subscription at once.

## Trying candidates on real tasks

The goal is one approved configuration per task class: the cheapest or fastest one that is good enough, called every time. Candidates come from [candidates.md](candidates.md) ("Lead decision" section) and are compared with the class primary on benchmarks at night and on real tasks by day.

- **Which runs.** Only runs whose result a check or a reviewer accepts and that change nothing outside the branch: `small-edit`, bounded `feature` work with tests, `long-run` jobs that meet the conditions below, and `code-review` as a shadow (below). Never a lead, a plan, a design or release review, a migration, an external action or work on real data.
- **Which candidates.** Only those listed as "A/B now" in candidates.md, in the same tier as the primary, with at least one accepted benchmark run. A candidate without benchmark runs goes to the night benchmark first.
- **How often.** About one eligible run in four. The lead decides at brief time with `node -e "console.log(Math.random() < 0.25 ? 'candidate' : 'primary')"` and does not re-roll. The quota table in ROUTING.md still applies: a Devin candidate runs only while Devin is under its "Step down" threshold.
- **Long runs.** A `long-run` job is drawn only when all of this holds; otherwise the primary takes it without a draw:
  - A script decides the result. The check exists before the start, the lead has seen it fail on the unfinished state, and it covers the whole output, not a sample.
  - The job works in its own worktree on copies of its inputs, with no external action, and discarding the branch undoes all of it.
  - Nobody waits for the result: there is time to repeat the whole job on the primary after a failure.
  - The brief follows "Long unattended runs" above (no questions, progress file after each stage, wall-time cap) and names the files the agent must not change.
  - The quota table allows the candidate, and no other long run is active on its subscription.

  The arms are of one tier: a cheap candidate is drawn against the cheap primary, only for jobs the lead would give to the cheap tier anyway. In the morning the lead runs the check from its own copy, compares inputs and checks with the originals, and reads the diff before accepting. A failed job is repeated on the primary from a clean start, not from the candidate's leftovers.
- **Code review as a shadow.** A candidate reviewer runs next to the primary reviewer on the same head, never instead of it. The lead scores both (`findings`, `confirmed`, `unique`, `false`); only the primary's verdict gates the merge. This is the one place where a cheap-tier model may review, because nothing depends on its verdict.
- **Recording.** Start with `record-run.mjs --ab candidate` (or `--ab primary` for the primary arm of a drawn run); the draft record and the registry record carry `"ab"`. Interventions and quality are filled as for any run.
- **Stop.** Two rejected real-task runs of a candidate take it out of A/B until it passes a benchmark again. In a long run one is enough if the candidate edited inputs or checks, acted outside its worktree, or reported work it had not done.
- **Recommendable.** As in recommendations.md: five evaluations on two benchmarks of the class (the generated status). Real-task A/B runs do not count toward it; they feed adoption.
- **Adoption.** A recommendable candidate replaces the primary when it has at least five real-task A/B runs (a retry of the same brief counts as one run with its final outcome) and its first-attempt acceptance rate is not lower than the primary's over the primary-arm runs of the same class in the same period, while it costs less or finishes faster. For shadow reviews the comparison is per task: confirmed findings and false findings against the primary on the same head. The lead proposes the change with the numbers; the owner approves; recommendations.md and the tier table then name it.

## Keeping the registry current

- **Weekly review** (start of the week, by any lead whose project uses the harness):
  1. `node registry/model-scan.mjs` — compares the models and Devin tariffs of the local clients with `registry/model-snapshot.json` and prints added, removed and repriced models.
  2. Check fresh public sources (vendor pricing pages, changelogs, independent benchmarks) for price, limit and behaviour changes. Record the date of every source; ignore sources older than about three months unless nothing newer exists.
  3. Update `catalog.json` (`checked_on`, tariffs with source and date), the tier table in ROUTING.md and the dates below. Commit the new snapshot with `node registry/model-scan.mjs --write`.
  4. Run `doctor` in each project. Return each project's pending lessons and run records, cut the week's version, then bring the merged harness to every project ([core/HARNESS_UPDATE.md](../core/HARNESS_UPDATE.md); `update-all --commit` for all registered projects on a machine).
  5. Ask what can be deleted. Read the client changelogs since the last review and look for rules here and in `core/` that a client, a hook or a script now covers. A new rule goes in only when an old one goes out, because leads stop reading a long harness.
- **A new model** is triaged in the tier its price suggests: one `small-edit` and one `code-review` benchmark run (cheap tier: `small-edit` only), recorded like any other run. Two acceptances make it a candidate in its tier. Before a candidate takes real `feature` or `long-run` work it must also pass that class's gate benchmark (`feature/home-chores`, `long-run/ledger-reconcile`); the gates do not rank models (the primary and Haiku both score 100 %), so ranking comes from real-task A/B.
- **Drift check** once a month: re-run each class's primary on one benchmark. A rejection opens a comparison run for that class.
- Observations from real tasks (hangs, loops, edited checks, stop-to-ask) go into the run record's `interventions` and `quality.comment`, and into `LESSONS.md` when they change how a client is used.

## Tariff dates

Prices are in `catalog.json`. Known dates (Devin docs and `devin models`, 2026-12-19): standard SWE-2.1, SWE-2 and SWE-2 Flash are free in Devin Desktop and CLI on applicable plans and do not reduce quota ([quota docs](https://docs.devin.ai/desktop/accounts/quota)); priority and ultrafast variants are paid. On trial plans SWE-2.1 was free until 2026-12-08, is $0.50/$2.50 per 1M tokens until 2027-01-30 and $2/$10 after; SWE-2 is $0.50/$2.50 until 2026-12-31 and $3/$15 after. Gemini 3.7 Flash and Gemini 3.8 Flash intro price $0.75/$3.75 ends 2026-12-31 ($1.5/$7.5 after). Gemini 4 Argon promo ended 2026-12-01.
