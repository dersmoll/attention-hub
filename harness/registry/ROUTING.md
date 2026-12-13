# Choosing a model by tier and quota

How an orchestrator picks a configuration for a run and when it switches. Results per class are in [recommendations.md](recommendations.md); clients, flags and quota readers are in [catalog.json](catalog.json) and the adapters.

## Tiers

| Tier | Use for | Configurations (2026-12-13) |
|---|---|---|
| premium | Decisions that are expensive to get wrong: planning a stage or a project, validating a design or a release, a second opinion on a disputed finding, a hard review of one change | Codex · GPT-6.3 Astra Medium (replaces GPT-6.2 Astra), Devin · Claude Fable 5.2, Devin · Gemini 4 Neon/Argon, Antigravity · Gemini 4 Hydrogen High |
| main | Everyday work: leading a stage, features, reviews | Claude Code · Opus 5.5 Medium (owner default), Claude Code · Sonnet 5.5 Medium, Codex · GPT-6.2 Sol Medium |
| cheap | Bounded edits with a reproducible check, subagent chores, bulk mechanical work | Claude Code · Haiku 5.5, Codex · GPT-6 Luna, Devin · DeepSeek V4.1 Flash, Devin · SWE-2.1 |

- Compare and substitute only within a tier. A reserve is the next configuration of the same tier, never a step to another tier.
- Start a task in the lowest tier its class recommends. Escalate one tier after two rejected attempts on the same brief, or at once if the task turns out to need judgement the brief did not foresee.
- Premium runs need a stated reason (which decision they validate) and are proposed to the owner with the expected quota cost unless the project's rules already allow them.
- Premium is chosen per run, never as the default executor of a task class. A project rule may allow premium for named kinds of runs (stage planning, release validation), but code, reviews and audits of a stage go to the main tier unless a run has its own reason. In December 2026 a plan that made Codex Astra the default for all code and reviews exhausted both Codex accounts several times in one day.
- Codex Astra runs at Medium, the level its vendor recommends. Higher effort needs a reason in the brief.
- Cheap models do not review code: published recall of Flash-class and Luna reviewers is 7–16 %. A cheap executor's work is accepted by a main-tier reviewer or by the benchmark-style check in its brief.

## Quota rules

Read the quota of the subscription and account before every launch (see the adapter), and again at each clean point of a long task. "Week" and "5 h" are the used share of the current window. "Pace" compares the used share of the week with the elapsed share of that week. Codex keeps the last reading in its session logs too (`rate_limits` in `token_count` events), so a lead can read it without starting the client.

The owner has two Codex accounts, the work Team plan and the personal Plus plan, and switches the active one from time to time. Read the quota of the account that will actually run the task, record it in the brief, and do not assume it from the previous launch.

| Subscription | Normal | Step down | Stop |
|---|---|---|---|
| Claude (Opus, Sonnet, Haiku) | Week < 70 % | Week 70–85 % or 5 h > 80 %: main-tier executors move to Sonnet (separate limit) or Codex Sol; keep Opus for the lead session | Week > 85 %: no Claude executors; the lead hands off or waits for the reset if its own work is at risk |
| Codex work, Team (Sol, Luna, Astra) | Week < 50 % and 5 h < 30 %: Astra allowed for premium runs | Week 50–80 % or 5 h 30–70 %: no Astra; Sol and Luna only | Week > 80 % or 5 h > 70 %: Luna only, or wait for the reset |
| Codex personal, Plus | Same thresholds, checked separately; Plus windows are smaller, so one run takes a larger share | — | Exhausted until its reset; do not schedule runs on it |
| Devin (Pro, per-token allowance) | Week < 60 %: Fable and Neon allowed for premium runs | Week 60–80 %: cheap Devin models only (DeepSeek V4.1 Flash, SWE-2.1) | Week > 80 %: no Devin runs that are not already agreed |
| Antigravity (Gemini Plus) | ≥ 40 % of the week left: one Hydrogen High review costs about 18 % | Less than 40 % left: Hydrogen Medium only | Less than 20 % left: none |

- If pace is ahead by more than 20 points (for example 60 % used on day 3 of 7), treat the subscription one column further right.
- Before a launch, check that the run fits the rest of the 5-hour window: a task that hits 100 % mid-run stops without a report. Measured cost of one review-sized Codex run (about 2M input tokens, 25–30 tool calls, 2026-12-11…13): GPT-6.2 Sol High took 19–21 % of the 5-hour window and 3 % of the week; GPT-6.2 Astra High took 33–58 % and 5–9 %. GPT-6.3 Astra Medium is not measured yet; record its first runs.
- When a window crosses the "Stop" threshold while a worker is running, the lead lets it reach its next checkpoint, then moves the rest to another account or waits for the reset, with a handoff from the worker's progress file.
- Prefer the subscription whose window resets sooner when two choices are equal; a near reset makes its remaining quota cheaper.
- A promotion or a tariff change moves a configuration between tiers. Known dates: Devin SWE-2.1 is free until 2026-12-08, then $0.50/$2.50 per 1M tokens until 2027-01-30 and $2/$10 after.

## Long unattended runs

For jobs left running without supervision (overnight generation, parsing, analysis, test runs):

- Use a configuration accepted on the `long-run` benchmark class (see recommendations): main tier by default, cheap tier only for jobs whose result a script can check. Version 1 of the benchmark did not separate the models, so treat the first nights on real jobs as further evaluations and record them.
- Make sure the agent can run the project's toolchain in its mode before leaving it alone: in series 3 non-interactive workspace modes blocked `npm` for Devin and Claude, and Codex's Windows sandbox blocked the system Node.
- Check that the subscription can absorb the whole job: the week must stay under its "Step down" threshold after the expected spend, or the window must reset before the job ends.
- The brief says the agent works unattended: it never stops to ask, records every decision and doubt in its report, updates a progress file after each stage, and does not edit inputs or checks. Set a wall-time cap and an output location the lead checks in the morning.
- Do not start several long runs on the same subscription at once.

## Keeping the registry current

- **Weekly review** (start of the week, by any lead whose project uses the harness):
  1. `node registry/model-scan.mjs` — compares the models and Devin tariffs of the local clients with `registry/model-snapshot.json` and prints added, removed and repriced models.
  2. Check fresh public sources (vendor pricing pages, changelogs, independent benchmarks) for price, limit and behaviour changes. Record the date of every source; ignore sources older than about three months unless nothing newer exists.
  3. Update `catalog.json` (`checked_on`, tariffs with source and date), the tier table above and promotion dates. Commit the new snapshot with `node registry/model-scan.mjs --write`.
  4. Run `doctor` in each project. Return each project's pending lessons and run records, cut the week's version, then bring the merged harness to every project ([core/HARNESS_UPDATE.md](../core/HARNESS_UPDATE.md); `update-all --commit` for all registered projects on a machine).
- **A new model** is triaged in the tier its price suggests: one `small-edit` and one `code-review` benchmark run (cheap tier: `small-edit` only), recorded like any other run. Two acceptances make it a candidate in its tier.
- **Drift check** once a month: re-run each class's primary on one benchmark. A rejection opens a comparison run for that class.
- Observations from real tasks (hangs, loops, edited checks, stop-to-ask) go into the run record's `interventions` and `quality.comment`, and into `LESSONS.md` when they change how a client is used.
