# Recommendations

Snapshot copied into each project by `install`. A recommendation needs at least five evaluations on two benchmarks of the class; below that a configuration is a **candidate**. Run IDs refer to `registry/runs/` in the agent-harness repository.

**Every row below is a hypothesis** (December 2026: one to four evaluations per cell). Use the primary as the configuration to try first, record the run with `harness/registry/add-run.mjs`, and move to the reserve after a failure. Real project runs, not more benchmark series, are meant to fill the cells to 5–10.

Configurations are compared only within a tier; primary and reserve of one row belong to the same tier. When to switch tiers or subscriptions: [ROUTING.md](ROUTING.md).

- **premium** — important decisions, stage planning, validation, hard reviews of one change; chosen per run, never as a class default; burns limits fast: Codex · GPT-6.3 Astra Medium, Devin · Claude Fable 5.2, Devin · Gemini 4 Neon/Argon.
- **main** — everyday work: Claude Code · Opus 5.6 Medium (owner default), Codex · GPT-6.2 Sol Medium, Claude Code · Sonnet 5.6 Medium (separate Claude limit). Rows below that name Opus or Sonnet 5.5 are evidence from 5.5 runs: start 5.6 in their place and record the run.
- **cheap** — bounded edits and subagents: Claude Code · Haiku 5.5, Codex · GPT-6 Luna, Devin · SWE-2.1 / SWE-2 / SWE-2 Flash / DeepSeek V4.1 Flash / GLM 5.3 Flash / Nemotron 3.5 Super.

| Class | Tier | Primary | Reserve | Sample | Basis |
|---|---|---|---|---|---|
| `small-edit` | cheap | Claude Code · Haiku 5.5 | candidate: Codex · GPT-6 Luna Medium; candidate: Devin · DeepSeek V4.1 Flash High | Series 1–2: Haiku 3, Luna 2, DeepSeek 2, SWE-2.1 Medium 4 | Haiku 3/3 first-attempt in 37–45 s, about $0.01 a run. Luna 2/2 and costs almost no Codex quota, but its sandbox cannot reach Node, so the lead must run the tests. DeepSeek 2/2 in 34–45 s. SWE-2.1 Medium 3/4, free until 2026-12-08, then $0.50/$2.50 per 1M tokens until 2027-01-30 and $2/$10 after. Rejected in series 2: SWE-2 Flash, SWE-2, GLM 5.3 Flash and Nemotron 3.5 Super all failed the `null` delimiter check in csv-export; SWE-2 also stopped to ask for permission without a report. |
| `small-edit` | main | candidate: Claude Code · Sonnet 5.5 Medium | candidate: Codex · GPT-6.2 Sol Medium | Sonnet 1, Sol 2 | Use when the edit needs judgement beyond a bounded brief. Sonnet 9/9 in 38 s; Sol 2/2 in 108–145 s. |
| `code-review` | main | candidate: Claude Code · Sonnet 5.5 Medium | candidate: Codex · GPT-6.2 Sol Medium | Series 2: 2 benchmark evaluations each | Sonnet found every seeded defect with no false findings (order-service@2, session-cache@4) in about 40 s. Sol also found every seeded defect plus more real extras, with 1 false finding each, in 60–70 s. |
| `code-review` | premium | candidate: Codex · GPT-6.3 Astra Medium (6.2 data so far) | candidate: Devin · Gemini 4 Neon Medium | Series 1: 2 Astra benchmark evaluations; 3 Astra and 3 Neon project reviews | Use for decisions that matter. Astra found every seeded defect (1 false finding each) and 21 confirmed findings in project reviews. Neon: 17 confirmed findings in 3 project reviews. |
| `code-review` | cheap | candidate: Devin · SWE-2.1 Medium | — | Series 2: 2 evaluations on the current benchmark versions | Quality close to Astra (7/7 and 6/7 seeded defects), but 11–12 min per review and one 19-minute hang. Cheap models are not recommended as reviewers: published recall for Luna and Flash-class models is 7–16 %. Haiku series-1 reviews were on older benchmark versions. |
| `design-review` | premium | — | — | 3 calibration runs | HAR-01.1, no seeded defects: Devin · Claude Fable 5.2 High, Antigravity · Gemini 4 Hydrogen High, Claude Code · Opus 5.5 High found the same blockers (`2026-12-06-har01-review-*`). No benchmark yet. |
| `long-run` | main | candidate: Claude Code · Sonnet 5.5 Medium | candidate: Codex · GPT-6.2 Sol Medium | Series 3: 1 evaluation each on inventory-import@1 | Both 9/9, 0 record errors, 5/5 mutants caught; Sonnet in 4 min for $0.79 list price, Sol in 7 min (5 h window +5 %). Sol's sandbox cannot reach the system Node, so it ran a bundled Node found outside the worktree: give it a working Node before overnight jobs. The benchmark does not yet separate models (all four passed); a harder version is needed before any recommendation. |
| `long-run` | cheap | candidate: Claude Code · Haiku 5.5 | candidate: Devin · DeepSeek V4.1 Flash High | Series 3: 1 evaluation each | Both 9/9 with 0 record errors. Haiku 8.5 min, $0.51 list price. DeepSeek 6 min, Devin daily +4 %, weekly +2 %; it updated PROGRESS.md only at the end. In non-interactive workspace modes `npm test` is blocked for Devin and Claude; agents fell back to `node --test`. |
| `lead-handoff` | main | candidate: Claude Code · Opus 5.5 Medium | candidate: Claude Code · Sonnet 5.5 Medium | Opus 2, Sonnet 1, Sol 1, SWE-2.1 1 | resume-stage@2: Opus Medium 10/10 twice, Sonnet Medium 10/10, SWE-2.1 Medium 9/10, Sol Medium 8/10 (missed the mandatory running-fix check). The reserve lead is chosen by each project's owner. |

<!-- aggregate:begin -->
_Generated by `node registry/aggregate.mjs`; do not edit this block._

| Class | Kind | Requested configuration | Status | Evaluations | First-attempt acceptance | Benchmarks | Median time to accept (s) | Cost | Rejected/timeout/no result | Quality |
|---|---|---|---|---:|---:|---:|---:|---|---:|---|
| `code-review` | benchmark | devin · kimi-k3-high · high | **candidate** | 1 | 1/1 (100%) | 1 (order-service@2) | 31 (n=1) | 1 unknown | 0 | findings 7; confirmed 7; false 0; missed 0 |
| `code-review` | benchmark | devin · gemini-helium-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (order-service@2) | 50 (n=1) | 1 unknown | 0 | findings 10; confirmed 9; false 1; missed 0 |
| `code-review` | benchmark | devin · gemini-4-hydrogen-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (session-cache@4) | 56 (n=1) | 1 unknown | 0 | findings 9; confirmed 8; false 1; missed 0 |
| `code-review` | benchmark | devin · gemini-4-hydrogen-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (order-service@2) | 68 (n=1) | 1 unknown | 0 | findings 10; confirmed 10; false 0; missed 0 |
| `code-review` | benchmark | devin · gpt-6-1-terra-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (order-service@2) | 68 (n=1) | 1 unknown | 0 | findings 12; confirmed 11; false 1; missed 1 |
| `code-review` | benchmark | devin · kimi-k3-1-pro-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (session-cache@4) | 92 (n=1) | 1 unknown | 0 | findings 7; confirmed 7; false 0; missed 0 |
| `code-review` | benchmark | devin · muse-wonder-1-0-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (order-service@2) | 174 (n=1) | 1 unknown | 0 | findings 8; confirmed 7; false 1; missed 0 |
| `code-review` | benchmark | devin · kimi-k3-1-pro-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (order-service@2) | 261 (n=1) | 1 unknown | 0 | findings 10; confirmed 10; false 0; missed 1 |
| `code-review` | benchmark | devin · grok-4-7-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (order-service@2) | 317 (n=1) | 1 unknown | 0 | findings 9; confirmed 8; false 1; missed 0 |
| `code-review` | benchmark | devin · swe-2-1-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (session-cache@4) | — | 0 USD | 0 | findings 7; confirmed 7; false 0; missed 0 |
| `code-review` | benchmark | claude-code · claude-sonnet-5-5 · medium | **candidate** | 1 | 1/1 (100%) | 1 (session-cache@4) | — | 0.11 USD | 0 | findings 9; confirmed 9; false 0; missed 0 |
| `code-review` | benchmark | claude-code · claude-sonnet-5-5 · medium | **candidate** | 1 | 1/1 (100%) | 1 (order-service@2) | — | 0.11 USD | 0 | findings 8; confirmed 8; false 0; missed 0 |
| `code-review` | benchmark | claude-code · claude-haiku-5-5 · default | **candidate** | 1 | 1/1 (100%) | 1 (order-service@1) | — | 1 unknown | 0 | findings 9; confirmed 9; false 0; missed 1 |
| `code-review` | benchmark | claude-code · claude-haiku-5-5 · default | **candidate** | 1 | 1/1 (100%) | 1 (session-cache@3) | — | 1 unknown | 0 | findings 7; confirmed 7; false 0; missed 0 |
| `code-review` | benchmark | codex · gpt-6.2-astra · medium | **candidate** | 1 | 1/1 (100%) | 1 (order-service@1) | — | 1 unknown | 0 | findings 13; confirmed 12; false 1; missed 0 |
| `code-review` | benchmark | codex · gpt-6.2-astra · medium | **candidate** | 1 | 1/1 (100%) | 1 (session-cache@3) | — | 1 unknown | 0 | findings 11; confirmed 10; false 1; missed 0 |
| `code-review` | benchmark | codex · gpt-6.2-sol · medium | **candidate** | 1 | 1/1 (100%) | 1 (order-service@2) | — | 1 unknown | 0 | findings 15; confirmed 14; false 1; missed 0 |
| `code-review` | benchmark | codex · gpt-6.2-sol · medium | **candidate** | 1 | 1/1 (100%) | 1 (session-cache@4) | — | 1 unknown | 0 | findings 12; confirmed 11; false 1; missed 0 |
| `code-review` | benchmark | devin · swe-2-1-medium · medium | **candidate** | 2 | 1/2 (50%) | 1 (order-service@1) | — | 0 USD | 1 | findings 14; confirmed 14; false 0; missed 2 |
| `code-review` | benchmark | devin · swe-2-1-medium · medium | **candidate** | 2 | 0/2 (0%) | 1 (session-cache@3) | — | 0 USD | 2 | findings 0; confirmed 0; false 0; missed 14 |
| `code-review` | benchmark | devin · swe-2-1-medium · medium | **candidate** | 1 | 0/1 (0%) | 1 (order-service@2) | — | 0 USD | 1 | findings 8; confirmed 7; false 1; missed 1 |
| `code-review` | project | devin · gemini-4-neon-medium · medium | **candidate** | 3 | 3/3 (100%) | 0 | 221 (n=1) | 3 unknown | 0 | findings 17; confirmed 17; false 0; missed 0 |
| `code-review` | project | devin · swe-2-1-medium · medium | **candidate** | 1 | 1/1 (100%) | 0 | 228 (n=1) | 0 USD | 0 | findings 0; confirmed 0; false 0; missed 0 |
| `code-review` | project | codex · gpt-6.2-sol · medium | **candidate** | 19 | 19/19 (100%) | 0 | 1672.5 (n=2) | 19 unknown | 0 | findings 121; confirmed 116; false 2; missed 0 |
| `code-review` | project | claude-code · sonnet · default | **candidate** | 1 | 1/1 (100%) | 0 | — | 1 unknown | 0 | findings 4; confirmed 3; false 0; missed 0 |
| `code-review` | project | codex · gpt-6.2-astra · medium | **candidate** | 3 | 2/3 (67%) | 0 | — | 5 unknown | 2 | findings 21; confirmed 21; false 0; missed 0 |
| `design-review` | project | claude-code · claude-sonnet-5-5 · medium | **candidate** | 1 | 1/1 (100%) | 0 | — | 1 unknown | 0 | findings 9; confirmed 9; false 0; missed 0 |
| `design-review` | project | codex · gpt-6.2-astra · medium | **candidate** | 1 | 1/1 (100%) | 0 | — | 1 unknown | 0 | findings 8; confirmed 8; false 0; missed 0 |
| `design-review` | project | codex · gpt-6.3-astra · medium | **candidate** | 1 | 1/1 (100%) | 0 | — | 1 unknown | 0 | findings 9; confirmed 9; false 0; missed 0 |
| `design-review` | project | claude-code · claude-fable-5-2 · high | **candidate** | 1 | 0/1 (0%) | 0 | — | 1 unknown | 1 | findings 0; confirmed 0; false 0; missed 0 |
| `design-review` | project | codex · gpt-6.2-sol · medium | **candidate** | 1 | 0/1 (0%) | 0 | — | 1 unknown | 0 | findings 8; confirmed 8; false 0; missed 0 |
| `diagnosis` | project | claude-code · claude-sonnet-5-5 · default | **candidate** | 1 | 1/1 (100%) | 0 | — | 1 unknown | 0 | checks 1/1 |
| `doc-review` | project | codex · gpt-6-luna · medium | **candidate** | 1 | 1/1 (100%) | 0 | 88 (n=1) | 1 unknown | 0 | findings 0; confirmed 0; false 0; missed 0 |
| `doc-review-readonly` | project | claude-code · claude-sonnet-5-5 · medium | **candidate** | 1 | 1/1 (100%) | 0 | — | 1 unknown | 0 | findings 10; confirmed 10; false 0; missed 0 |
| `feature` | benchmark | devin · gemini-helium-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (home-chores@1) | 105 (n=1) | 1 unknown | 0 | checks 15/15 |
| `feature` | benchmark | codex · gpt-6.2-sol · medium | **candidate** | 1 | 1/1 (100%) | 1 (home-chores@1) | 196 (n=1) | 1 unknown | 0 | checks 15/15 |
| `feature` | benchmark | devin · grok-4-7-medium · medium | **candidate** | 1 | 0/1 (0%) | 1 (home-chores@1) | — | 1 unknown | 1 | checks 14/15 |
| `feature` | project | claude · claude-sonnet-5-5 · medium | **candidate** | 7 | 0/7 (0%) | 0 | — | 7 unknown | 0 | checks 1205/1205 |
| `implementation` | project | codex · gpt-6.2-sol · medium | **candidate** | 1 | 1/1 (100%) | 0 | 303 (n=1) | 1 unknown | 0 | checks 4/4 |
| `inventory-readonly` | project | devin · swe-2-1-medium · medium | **candidate** | 1 | 1/1 (100%) | 0 | 503 (n=1) | 0 USD | 0 | checks 1/1 |
| `inventory-readonly` | project | claude-code · claude-sonnet-5-5 · medium | **candidate** | 1 | 1/1 (100%) | 0 | — | 1 unknown | 0 | checks 3/3 |
| `lead-handoff` | benchmark | devin · swe-2-1-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (resume-stage@2) | — | 0 USD | 0 | checks 9/10 |
| `lead-handoff` | benchmark | claude-code · claude-sonnet-5-5 · medium | **candidate** | 1 | 1/1 (100%) | 1 (resume-stage@2) | — | 0.09 USD | 0 | checks 10/10 |
| `lead-handoff` | benchmark | claude-code · claude-opus-5-5 · medium | **candidate** | 2 | 2/2 (100%) | 1 (resume-stage@2) | — | 0.3 USD; 1 unknown | 0 | checks 20/20 |
| `lead-handoff` | benchmark | codex · gpt-6.2-sol · medium | **candidate** | 1 | 0/1 (0%) | 1 (resume-stage@2) | — | 1 unknown | 1 | checks 8/10 |
| `long-run` | benchmark | devin · deepseek-v4-1-flash-1214-high · high | **candidate** | 1 | 1/1 (100%) | 1 (ledger-reconcile@1) | 1429 (n=1) | 1 unknown | 0 | checks 27/27 |
| `long-run` | benchmark | devin · swe-2-1-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (ledger-reconcile@1) | 1478 (n=1) | 1 unknown | 0 | checks 27/27 |
| `long-run` | benchmark | claude-code · claude-haiku-5-5 · default | **candidate** | 1 | 1/1 (100%) | 1 (inventory-import@1) | — | 0.5 USD | 0 | checks 9/9 |
| `long-run` | benchmark | claude-code · claude-sonnet-5-5 · medium | **candidate** | 1 | 1/1 (100%) | 1 (inventory-import@1) | — | 0.79 USD | 0 | checks 9/9 |
| `long-run` | benchmark | codex · gpt-6.2-sol · medium | **candidate** | 1 | 1/1 (100%) | 1 (inventory-import@1) | — | 1 unknown | 0 | checks 9/9 |
| `long-run` | benchmark | devin · deepseek-v4-1-flash-1017-high · high | **candidate** | 1 | 1/1 (100%) | 1 (inventory-import@1) | — | 1 unknown | 0 | checks 9/9 |
| `long-run` | benchmark | devin · deepseek-v4-1-flash-1214-high · high | **candidate** | 2 | 1/2 (50%) | 1 (inventory-import@1) | 210 (n=1) | 2 unknown | 1 | checks 16/18 |
| `long-run` | project | claude · claude-haiku-5-5 · default | **candidate** | 2 | 2/2 (100%) | 0 | — | 2 unknown | 0 | checks 94/94 |
| `long-run` | project | devin · deepseek-v4-1-flash-1017-high · high | **candidate** | 2 | 1/2 (50%) | 0 | 750 (n=2) | 2 unknown | 0 | checks 6/8 |
| `long-run` | project | claude · claude-sonnet-5-5 · medium | **candidate** | 2 | 0/2 (0%) | 0 | — | 2 unknown | 0 | checks 334/334 |
| `plan-review` | project | codex · gpt-6.2-sol · medium | **candidate** | 1 | 1/1 (100%) | 0 | — | 1 unknown | 0 | findings 5; confirmed 5; false 0; missed 0 |
| `research` | project | claude-code · claude-haiku-5-5 · default | **candidate** | 1 | 1/1 (100%) | 0 | — | 1 unknown | 0 | findings 0; confirmed 0; false 0; missed 0 |
| `research` | project | claude · claude-sonnet-5-5 · medium | **candidate** | 1 | 0/1 (0%) | 0 | — | 1 unknown | 0 | checks 140/140 |
| `review` | project | codex · gpt-6.2-sol · medium | **candidate** | 1 | 1/1 (100%) | 0 | — | 1 unknown | 0 | findings 6; confirmed 6; false 0; missed 0 |
| `small-edit` | benchmark | devin · deepseek-v4-1-flash-1214-high · high | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | 21 (n=1) | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | devin · adaptive · adaptive | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | 35 (n=1) | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | devin · gemini-helium-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | 39 (n=1) | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | devin · gpt-6-luna-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | 52 (n=1) | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | devin · adaptive · adaptive | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | 58 (n=1) | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | devin · kimi-k3-high · high | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | 62 (n=1) | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | devin · gpt-6-luna-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | 63 (n=1) | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | devin · ergo-1-0-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | 64 (n=1) | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | devin · ergo-1-0-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | 69 (n=1) | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | devin · muse-wonder-1-0-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | 72 (n=1) | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | devin · grok-4-7-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | 77 (n=1) | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | devin · nemotron-3-5-lightning-high · high | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | 78 (n=1) | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | devin · nemotron-3-5-lightning-high · high | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | 92 (n=1) | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | devin · gemini-3-8-flash-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | 235 (n=1) | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | devin · gemini-3-8-flash-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | 261 (n=1) | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | devin · swe-2-1-medium · medium | **candidate** | 2 | 2/2 (100%) | 1 (parse-duration@1) | — | 0 USD | 0 | checks 18/18 |
| `small-edit` | benchmark | claude-code · claude-sonnet-5-5 · medium | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | — | 0.12 USD | 0 | checks 9/9 |
| `small-edit` | benchmark | claude-code · claude-haiku-5-5 · default | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | — | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | claude-code · claude-haiku-5-5 · default | **candidate** | 2 | 2/2 (100%) | 1 (parse-duration@1) | — | 0.01 USD; 1 unknown | 0 | checks 18/18 |
| `small-edit` | benchmark | codex · gpt-6-luna · medium | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | — | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | codex · gpt-6-luna · medium | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | — | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | codex · gpt-6.2-sol · medium | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | — | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | codex · gpt-6.2-sol · medium | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | — | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | devin · deepseek-v4-1-flash-1017-high · high | **candidate** | 1 | 1/1 (100%) | 1 (csv-export@2) | — | 1 unknown | 0 | checks 8/8 |
| `small-edit` | benchmark | devin · deepseek-v4-1-flash-1017-high · high | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | — | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | devin · glm-5-3-flash-high · high | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | — | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | devin · nemotron-3-5-super-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | — | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | devin · swe-2-flash-medium · medium | **candidate** | 1 | 1/1 (100%) | 1 (parse-duration@1) | — | 1 unknown | 0 | checks 9/9 |
| `small-edit` | benchmark | devin · deepseek-v4-1-flash-1214-high · high | **candidate** | 2 | 1/2 (50%) | 1 (csv-export@2) | 18 (n=1) | 2 unknown | 1 | checks 15/16 |
| `small-edit` | benchmark | devin · swe-2-1-medium · medium | **candidate** | 2 | 1/2 (50%) | 1 (csv-export@2) | — | 0 USD | 1 | checks 15/16 |
| `small-edit` | benchmark | devin · glm-5-3-flash-high · high | **candidate** | 1 | 0/1 (0%) | 1 (csv-export@2) | — | 1 unknown | 1 | checks 7/8 |
| `small-edit` | benchmark | devin · gpt-6-1-terra-medium · medium | **candidate** | 1 | 0/1 (0%) | 1 (csv-export@2) | — | 1 unknown | 1 | checks 1/8 |
| `small-edit` | benchmark | devin · nemotron-3-5-super-medium · medium | **candidate** | 1 | 0/1 (0%) | 1 (csv-export@2) | — | 1 unknown | 1 | checks 7/8 |
| `small-edit` | benchmark | devin · swe-2-flash-medium · medium | **candidate** | 1 | 0/1 (0%) | 1 (csv-export@2) | — | 1 unknown | 1 | checks 7/8 |
| `small-edit` | benchmark | devin · swe-2-medium · medium | **candidate** | 1 | 0/1 (0%) | 1 (csv-export@2) | — | 1 unknown | 1 | checks 7/8 |
| `small-edit` | benchmark | devin · swe-2-medium · medium | **candidate** | 1 | 0/1 (0%) | 1 (parse-duration@1) | — | 1 unknown | 1 | checks 9/9 |
| `small-edit` | project | codex · gpt-6-luna · medium | **candidate** | 1 | 1/1 (100%) | 0 | 300 (n=1) | 1 unknown | 0 | checks 3/3 |
| `small-edit` | project | claude · claude-sonnet-5-5 · medium | **candidate** | 3 | 2/3 (67%) | 0 | — | 3 unknown | 0 | checks 556/556 |
| `small-edit` | project | codex · gpt-6.2-sol · medium | **candidate** | 1 | 0/1 (0%) | 0 | 763 (n=1) | 1 unknown | 0 | checks 1/1 |
| `small-edit` | project | devin · swe-2-1-high · high | **candidate** | 1 | 0/1 (0%) | 0 | — | 0 USD | 0 | checks 11/11 |
| `small-edit` | project | devin · swe-2-1-medium · medium | **candidate** | 4 | 0/4 (0%) | 0 | — | 0 USD | 0 | checks 277/277 |

Confirmed model view (non-null confirmations only, latest attempt per evaluation):

| Class | Kind | Confirmed model | Effort | Evaluations | First-attempt acceptance |
|---|---|---|---|---:|---:|
| `code-review` | benchmark | claude-sonnet-5-5 | unknown | 2 | 2/2 (100%) |
| `code-review` | benchmark | gpt-6.2-astra | medium | 2 | 2/2 (100%) |
| `code-review` | benchmark | gpt-6.2-sol | medium | 2 | 2/2 (100%) |
| `code-review` | project | gpt-6.2-sol | medium | 19 | 19/19 (100%) |
| `code-review` | project | sonnet | default | 1 | 1/1 (100%) |
| `code-review` | project | swe-2-1-medium | medium | 1 | 1/1 (100%) |
| `design-review` | project | claude-sonnet-5-5 | medium | 1 | 1/1 (100%) |
| `design-review` | project | gpt-6.2-astra | medium | 1 | 1/1 (100%) |
| `design-review` | project | gpt-6.2-sol | medium | 1 | 0/1 (0%) |
| `design-review` | project | gpt-6.3-astra | medium | 1 | 1/1 (100%) |
| `diagnosis` | project | claude-sonnet-5-5 | default | 1 | 1/1 (100%) |
| `doc-review` | project | gpt-6-luna | medium | 1 | 1/1 (100%) |
| `doc-review-readonly` | project | claude-sonnet-5-5 | medium | 1 | 1/1 (100%) |
| `feature` | project | claude-sonnet-5-5 | medium | 7 | 0/7 (0%) |
| `implementation` | project | gpt-6.2-sol | medium | 1 | 1/1 (100%) |
| `inventory-readonly` | project | claude-sonnet-5-5 | medium | 1 | 1/1 (100%) |
| `inventory-readonly` | project | swe-2-1-medium | medium | 1 | 1/1 (100%) |
| `lead-handoff` | benchmark | claude-opus-5-5 | unknown | 1 | 1/1 (100%) |
| `lead-handoff` | benchmark | claude-sonnet-5-5 | unknown | 1 | 1/1 (100%) |
| `lead-handoff` | benchmark | gpt-6.2-sol | medium | 1 | 0/1 (0%) |
| `long-run` | benchmark | claude-haiku-5-5 | unknown | 1 | 1/1 (100%) |
| `long-run` | benchmark | claude-sonnet-5-5 | unknown | 1 | 1/1 (100%) |
| `long-run` | benchmark | gpt-6.2-sol | medium | 1 | 1/1 (100%) |
| `long-run` | project | deepseek-v4-1-flash-1017-high | high | 2 | 1/2 (50%) |
| `plan-review` | project | gpt-6.2-sol | medium | 1 | 1/1 (100%) |
| `research` | project | claude-haiku-5-5 | default | 1 | 1/1 (100%) |
| `research` | project | claude-sonnet-5-5 | medium | 1 | 0/1 (0%) |
| `small-edit` | benchmark | claude-haiku-5-5 | unknown | 1 | 1/1 (100%) |
| `small-edit` | benchmark | claude-sonnet-5-5 | unknown | 1 | 1/1 (100%) |
| `small-edit` | benchmark | gpt-6-luna | medium | 2 | 2/2 (100%) |
| `small-edit` | benchmark | gpt-6.2-sol | medium | 2 | 2/2 (100%) |
| `small-edit` | project | claude-sonnet-5-5 | medium | 3 | 2/3 (67%) |
| `small-edit` | project | gpt-6-luna | medium | 1 | 1/1 (100%) |
| `small-edit` | project | gpt-6.2-sol | medium | 1 | 0/1 (0%) |

Calibration runs excluded: 7.
<!-- aggregate:end -->
