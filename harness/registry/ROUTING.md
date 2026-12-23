# Choosing a model by tier and quota

Results per class are in [recommendations.md](recommendations.md); prices, flags and quota readers in [catalog.json](catalog.json). A/B runs, long unattended jobs and the weekly review: [EXPERIMENTS.md](EXPERIMENTS.md).

## Tiers

| Tier | Use for | Configurations (2026-12-23) |
|---|---|---|
| premium | One decision that is expensive to get wrong: a plan, a design, a release, a disputed finding | Codex · GPT-6.3 Astra Medium; Devin · Claude Fable 5.2 (in Claude Code it needs paid credits); Devin · Gemini 4 Neon or Gemini 4 Argon; Antigravity · Gemini 4 Hydrogen High |
| main | Everyday work: leading, features, reviews | Claude Code · Opus 5.6 Medium (owner default) or Sonnet 5.6 Medium; Codex · GPT-6.2 Sol Medium. Without runs yet: Devin · Gemini 4 Hydrogen, Gemini Helium, Claude Sonnet 5.6, GPT-5.6 Sol |
| cheap | Work whose result a script can check | Devin · SWE-2.1 (free on Pro); Claude Code · Haiku 5.5; Codex · GPT-6 Luna; Devin · DeepSeek V4.1 Flash. Without runs yet: Gemini 3.8 Flash |

- Start in the lowest tier the class recommends. Go one tier up after two rejected attempts on one brief, or at once when the task needs judgement the brief did not foresee. A reserve is another configuration of the same tier.
- Premium needs a named decision and the owner's approval with the expected quota, for each run. A plan that made Astra the default for code and reviews emptied both Codex accounts several times in one day.
- Medium effort by default. Levels do not carry over between models, so a higher one needs a reason.
- Cheap models do not review: published recall is 7–16 %. A main-tier reviewer or a script accepts their work.

## Quota rules

Read the quota before every launch and at clean points of a long task: `node <source>/scripts/watch.mjs` prints each Codex account with its level; for Claude open `/usage` in the client. "Week" and "5 h" are the used share of the window.

| Subscription | Normal | Step down | Stop |
|---|---|---|---|
| Claude (Opus, Sonnet, Haiku) | Week < 70 % | Week 70–95 % or 5 h > 80 %: main-tier executors move to Sonnet (separate limit) or Codex Sol; keep Opus for the lead session | Week > 95 %: no Claude executors; the lead hands off or waits for the reset if its own work is at risk |
| Codex work, Team (Sol, Luna, Astra) | Week < 50 % and 5 h < 30 %: Astra allowed for premium runs | Week 50–80 % or 5 h 30–70 %: no Astra; Sol and Luna only | Week > 80 % or 5 h > 70 %: Luna only, or wait for the reset |
| Codex personal, Plus | Same thresholds, checked separately; Plus windows are smaller, so one run takes a larger share | — | Exhausted until its reset; do not schedule runs on it |
| Devin (Pro, per-token allowance) | Week < 60 %: Fable and Neon allowed for premium runs | Week 60–80 %: cheap Devin models only (DeepSeek V4.1 Flash, SWE-2.1) | Week > 80 %: no Devin runs that are not already agreed |
| Antigravity (Gemini Plus) | ≥ 40 % of the week left: one Hydrogen High review costs about 18 % | Less than 40 % left: Hydrogen Medium only | Less than 20 % left: none |

- Used share ahead of the elapsed share of the week by more than 20 points: read one column further right.
- The run must fit the rest of the 5-hour window. One review on Codex took 19–21 % of it with Sol High and 33–58 % with GPT-6.2 Astra High.
- "Stop" reached while a worker runs: let it get to its next checkpoint, then move the rest to another account or wait for the reset.
- Of two equal choices take the subscription that resets sooner.
