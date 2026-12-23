# Lessons

Checked lessons about the process, collected from real runs in the owner's projects. Each entry has an ID, the source project, the observation, the evidence and how to apply it. When a lesson changes the way of working, the rule goes into `core/` and the entry links to it.

Projects add entries at the end of `harness/LESSONS.local.md`; each entry starts with a level-3 heading `### <project>-<YYYYMMDD>-<n> · <title>` (the title is optional). `export` appends new entries here with the source project noted. Domain lessons stay in the project. Model comparisons go to the model registry in the agent-harness repository.

### home-data-20261206-1 · Stage started before the previous one closed

**Observation.** After accepting one task, the lead started tasks of the next stage although the brief opened it only after an autonomous run and a measurement task was still open. The handoff called these items "postponed", and the owner's "we can follow the plan" was read as a command to start the next stage. The lead also assigned executors itself (its own model) where the owner planned to choose together. The owner's plan tree meanwhile read an old worktree, so what the owner saw diverged from `main`.

**Evidence.** Home Data PR #21 closed without merge, executors stopped; plan tab config pointed at `logs/docs-plan`.

**Apply.** [Common sense](core/COMMON_SENSE.md): check start conditions against the plan, restate ambiguous commands, let the owner choose executors, check which copy a view reads, clean up old worktrees.

### home-data-20261206-2 · Small Herdr and tooling facts

- `hc send` pastes text wrapped in `<hc from=…>`; `/exit` in Claude stays text, a shell gets a trailing `</hc>`. Exit Claude with `hc keys <t> ctrl+c` twice.
- `/resume` in Claude shows only sessions of the current folder; sessions from another checkout appear after Ctrl+A in the picker.
- A session's address changed after recovery; a report to the old address returned `finished`.
- Gradle daemons and the adb server of an executor kept its worktree locked after it stopped.
- A commit hook read the first heredoc line in the same command as `git commit` as the subject. Pass a PR body with `--body-file` in a separate command.
- `node --test <dir>` does not work in Node 24; use a glob.

**Apply.** The Herdr adapter (`adapters/herdr.md`), [Common sense](core/COMMON_SENSE.md) "stop what you started".

### home-data-20261202-1 · Orchestrator duplicated the executor's work

**Observation.** Devin ran the build, tests and lint and wrote a report, while the orchestrator in parallel reread the diff, polled the session and repeated the checks.

**Evidence.** 58 tool results in the orchestrator's turn; one request's input grew from about 229k to 285k tokens. One run.

**Apply.** Hand over the brief once, wait with the adapter's `wait`, limit the check of results to the task's criteria. [Handing over a task](core/README.md#handing-over-a-task)

### home-data-20261202-2 · Two kinds of recovery evidence

**Observation.** Restarting the app on a synthetic proof of concept confirmed recovery after the process stopped before the receipt was accepted. A literal cut of the response on the transport was checked with a local fixture. These are two separate pieces of evidence.

**Apply.** In the brief, name the interruption point, the environment and the recovery evidence in advance. In the report, describe the actual scenario and give the artifact hash if the result is used to accept a build.

### home-data-20261202-3 · One brief, one report

**Observation.** A single brief to an existing Devin session produced one summary message and a local report; the orchestrator waited with `hc wait`.

**Apply.** Prefer ending the orchestrator's turn after confirmed delivery for tasks that can run alone, and measure handover and report checking separately.

### home-data-20261206-3 · Fresh child session costs

**Observation.** In a lead-replacement drill, a fresh Claude Opus child session restored the context from a short handoff correctly, but the CLI reported about 194k cache-creation tokens: 221 MCP tool schemas took about 633 KB of compact JSON against a 5.6 KB system prompt.

**Apply.** Start children without MCP ([Continuity](core/CONTINUITY.md#session-context-and-cost)); compare telemetry on the next run.

### home-data-20261206-4 · Small plan, big review cost

**Observation.** One read-only design review on Antigravity · Gemini 4 Hydrogen High (about 2 minutes) used 18% of the weekly quota of a Gemini Plus subscription.

**Apply.** [Common sense](core/COMMON_SENSE.md): check quota before launching; prefer cheaper configurations for bounded tasks on small plans.

### home-data-20261206-5 · First trial of a new client on a synthetic brief

**Source project:** home-data

**Observation.** In Home Data the first trial of each new client or configuration (Devin, Gemini CLI, Antigravity) ran only on a synthetic brief and a local fixture. On the second attempt Gemini CLI reported it was no longer covered by the account's access, and the repeat moved to Antigravity (`agy`). The change of client cost a repeat on the fixture, not on project data.

**Evidence.** Home Data ORG-02.3 control run and its repeat through Antigravity (`plans/org-02.md` at commit 6b79c35 in the Home Data repository).

**Apply.** Give a client or configuration that has not worked in the project before only a synthetic brief and a local fixture. Real data, shared environments and release steps come after it has been accepted on that brief.


### home-data-20261206-6 · A lead-replacement drill is not a replacement

**Source project:** home-data

**Observation.** In a synthetic drill a fresh child session restored the context from a short handoff and chose the right first action: check the current worker and working tree, keep one write owner, leave an attempt without an artifact unconfirmed. It did not take over a real lead whose quota ran out, and recovery after exhaustion was not exercised.

**Evidence.** Home Data drill DEMO-07 (Claude Opus 5.5 Medium, 2026-12-06), local evidence in `logs/herdr/lead-handoff-drill/`.

**Apply.** Record a drill and a real handover as separate evidence. A reserve configuration checked only in a drill is confirmed for decisions from a handoff; say so when assigning it, and treat the first real handover as its acceptance run. [Continuity](core/CONTINUITY.md#replacing-the-lead-when-its-quota-runs-out)


### home-data-20261211-1 · Long processes on a remote Windows host need an Orca terminal, not SSH

**Source project:** home-data

**Observation.** A process the lead started on Acer with `Start-Process` through Windows OpenSSH was killed when the SSH session closed; its state file kept saying `measuring` with 0 samples, so the run looked alive. A process started by an Orca worker or in an Orca terminal on the paired runtime survived the session that started it.

**Evidence.** Home Data OPS-01.2, 2026-12-10: sampler PID 19856 (SSH) died within a minute; the night run PID 20852 (started by an Orca worker) and a sampler in `orca terminal create --environment 127.0.0.1 --command …` ran to the end. Local evidence in `logs/herdr/OPS-01.2/report.md`.

**Apply.** Start long processes on a paired Windows runtime with `orca terminal create --environment <remote> --worktree path:<wt> --command "<cmd>"` or through a worker; use SSH only for short read-only checks. Check that a state file is advancing, not only that it exists.


### home-data-20261211-2 · Orca remote workers: `--on`, repository root, one tool call per command

**Source project:** home-data

**Observation.** (1) `worker-start --environment <remote>` is refused with `agent_server_route_refused`; a worker on a paired runtime starts with `--on <remote>`, while `worker-release` takes no `--on` and works from the lead's Orca. (2) `record-run.mjs` takes the repository root as `<plan-root>`; passing `plans` put the journal in `plans/logs/`. (3) A cheap worker told to "keep working until T" ran the test suite 961 times in a shell loop, which is not the load of an agent session.

**Evidence.** Home Data OPS-01.2, 2026-12-10, Orca 1.4.302 lead and 1.4.292 headless runtime on Acer; records `821f4caf…`, `a45905ac…`, `bc615a22…` in `logs/herdr/OPS-01.2/`.

**Apply.** Use `--on` for remote workers and `.` as the plan root. A brief that uses an agent session as load says "each command is one separate tool call, no loops or scripts".


### home-data-20261213-x63026c37

**Source project:** home-data

Title: Removing a worker worktree deletes its ignored report

**Observation.** The SOM-01.1 executor wrote its report to the ignored `logs/herdr/SOM-01.1/report.md` inside its own Orca worktree. The lead removed the worktree after merging, and the report was gone; only the PR text and the agent mail kept the findings.

**Evidence.** Home Data SOM-01.1, 2026-12-13, main-pc worktree `som-01-1-scanner`.

**Apply.** Before `orca worktree rm`, copy `logs/herdr/<task>/` from the worker worktree into the lead checkout (scp for remote workers). Or name an absolute report path in the lead checkout in the brief.


### home-data-20261213-xe8e6d1f8

**Source project:** home-data

Title: Local checks and CI must read one test list

**Observation.** When GitHub Actions minutes ran out, executors fell back to a hand-made database stub. It passed a test that real CI failed, and the CI test list had already drifted from what the local runs used. A first `--sha` version of the local check silently read the list and ran the Windows steps from the working tree instead of the target commit, and still reported "passed".

**Evidence.** Home Data SOM-01.2 and OPS-04.1–04.2, 2026-12-13; PR #63, #65, #66.

**Apply.** Keep one ordered test list that both CI and the local check read. Check an exact commit; read the list from that commit; skip and say so for steps that cannot run on it. Fixed ports need a lock. An executor report states what did not run and why ("CI not run: limit"), never "CI passed". A reproducible setup script beats a backup of a mutable dev VM disk.


### home-data-20261215-x596a1138 · Orca · record-run.mjs (checkPlanTask) requires the plan row's machi...

**Source project:** home-data

- 2026-12-15 · Orca · `record-run.mjs` (`checkPlanTask`) requires the plan row's machine to match the launch machine for every role, so a planned cross-machine reviewer (executor on main-pc, reviewer on Acer) cannot be recorded. OPS-04.5 ran the reviewer on main-pc instead. Either allow a reviewer/consult on another machine or say in the proposal that reviewers run on the task's machine.


### home-data-20261215-x6b7c1422

**Source project:** home-data

Title: Proactive work by a lead while the owner is away

**Observation.** The owner wants the lead to keep the machines busy at night: start tasks that are technically unblocked and safe for cheap models even before their turn in the plan, accept them as lead and mark them "done in advance, waits for owner acceptance". The owner's goal is a proactive agent with common sense for routine and deferred work. There is no shared rule yet for what is safe to do ahead, how to mark it, and where to keep notes.

**Evidence.** Home Data, night of 2026-12-15 on Acer: owner's decision recorded in `docs/handoffs/2026-12-15-lead-night-acer.md`; project log `docs/PROACTIVE_LOG.md`.

**Apply.** Proposal for a new shared file `core/PROACTIVE.md` (through HARNESS_UPDATE): a task qualifies only if its dependencies are done, it needs no owner decision, no external action beyond the standing approval (no merge, migration, release, real data), its check is reproducible, and it fits a cheap model. Each run gets one line in a project log (date, task, why safe, model, result, what the owner must accept). Plan rows say "done in advance, waits for owner acceptance". Housekeeping (deleting remote branches whose PR is merged and whose tip is in `main`) is safe; branches with commits outside `main` wait for the owner.


### home-data-20261215-x8673d0cc

**Source project:** home-data

Title: Plan check fails on a second machine when evidence links point to ignored logs

**Observation.** `record-run.mjs` reads the whole plan and refuses to start when any evidence link targets a missing file. Evidence links like `../logs/herdr/OPS-04.5/report.md` point into the ignored `logs/` that exists only on the machine that ran the task, so on another machine every start fails until `--no-plan` is used, which also drops the state and machine check.

**Evidence.** Home Data, 2026-12-15, Acer (Orca 1.4.309): `plans/ops-04.md:12 OPS-04.5: evidence: link target missing`.

**Apply.** Either the plan reader treats a missing target under the journal dir as a warning, or plans link evidence only to tracked files (PR, handoff, committed report). Until then use `--no-plan` and check the row's state and machine by hand.


### home-data-20261215-xe3c2b455

**Source project:** home-data

Title: Codex: disabling an MCP server that is not defined breaks the launch

**Observation.** `codex -c mcp_servers.cua_repl.enabled=false` with `--disable plugins` exits with `Error: invalid transport in mcp_servers.cua_repl`: the plugin that defined the server is gone, and the override creates a half-defined entry. Only `node_repl` remains after `--disable apps --disable plugins`.

**Evidence.** Home Data, 2026-12-15, Acer, Codex 0.177.4.

**Apply.** Run `codex --disable apps --disable plugins mcp list` first and add `-c mcp_servers.<name>.enabled=false` only for the servers it still lists.


### home-data-20261216-x0a646d06 · check-local · Two check-local runs on one PC (lead checking a PR wh...

**Source project:** home-data

- 2026-12-16 · check-local · Two `check-local` runs on one PC (lead checking a PR while a worker runs `--all`) break each other: the Gradle step ends with `gradlew --stop`, which stops the shared daemon of the other run ("Gradle build daemon has been stopped: stop command received"). SQL has a flock, Gradle has none. Either lock the Gradle step too or do not run two check-local at once.


### home-data-20261216-x4aa3d8b9 · brief · The lead's brief for the SOM-02.6 Android part asked to kee...

**Source project:** home-data

- 2026-12-16 · brief · The lead's brief for the SOM-02.6 Android part asked to keep an offline snapshot full, copying the plan's wording, but Android had no offline snapshot yet (that is SOM-02.4). The worker reported "snapshot updated only from a full list" and the lead accepted it; the owner found on Redmi that offline shows an empty list. **Apply.** Before naming an existing component in a brief, grep for it; when a worker reports on a part the diff does not touch, ask where it is.

### attention-hub-20261211-1 · Lead started workers before proposing them

**Source project:** attention-hub

**Observation.** The owner asked the lead to "use our harness and call helpers". The checkout was two commits behind `origin/main`, so the harness was not on disk; the lead used the generic Orca orchestration guide, read "call helpers" as approval, and started four research workers without proposing agents, models or quota first. The harness was found on `origin/main` only when a worker reported it.

**Evidence.** Orca Run `run_0f92d32e1f70`, four dispatches started 2026-12-11 before any proposal; harness commits `9170c20`, `3aa4635` absent locally until fast-forward.

**Apply.** Before any delegation, check `git log HEAD..origin/main` and that `harness/` exists; if the owner says "our harness" and it is missing, integrate or read it first. A request to "call helpers" is consent to delegate, not to a specific roster: propose agents, models and quota, then start. In `record-run.mjs`, pass only `worker-start` arguments after `--` (the script adds the command), and use a plan-shaped task ID such as `PLAN-01.review` even with `--no-plan`.


### attention-hub-20261214-1 · Lead defaulted every executor to Opus high and burned the owner's quota

**Source project:** attention-hub

**Observation.** Through WID-01 and REL-01 the lead started almost every executor as Claude Opus 5.5 with effort high, including a purely mechanical module split (REL-01.8: moving 2–4k-line Rust files into modules with an unchanged test set). The lead never read the Claude quota before a launch. The owner noticed the quota draining fast and asked whether that was intended; the lead stopped the run after three of four commits and restarted the rest on Sonnet 5.5 medium.

**Evidence.** Orca Run `run_0f92d32e1f70`, dispatch `ctx_84d0343fd13e` (Opus high, REL-01.8A) stopped 2026-12-14 after `bd4509b`; follow-on `ctx_ef99a030926f` on Sonnet 5.5 medium. `registry/ROUTING.md` already said: start in the lowest tier the class allows, Opus Medium is the main-tier default, read quota before every launch.

**Apply.** Before each `worker-start`, write one line in the proposal or brief: task class, tier, model and effort, and why. Mechanical moves, renames, splits with an unchanged test set and other script-checkable work go to the cheap or Sonnet medium tier; Opus is for judgement-heavy executors (dose, persistence, calendar identity) and at medium effort unless the brief says why high is needed. Read the quota first and follow the step-down column. Tell executors to read large files in ranges and print test summaries only. When the owner flags cost, stop or downgrade the running worker at once rather than letting it finish.

### derHeritage-20261214-1 · Plan evidence must point to tracked files

**Source project:** derHeritage

**Observation.** HER-00.5 evidence linked to `logs/reviews/her-00.5.md`. `read-plan` passed on main-pc, where the ignored file exists, and failed on the Acer clone, where it does not.

**Evidence.** derHeritage OPS-01.3, 2026-12-14: `PLAN_ERR plans/her-00.md:12 HER-00.5: evidence: link target missing` on Acer.

**Apply.** When accepting a task, move its evidence into a tracked path (e.g. `docs/reviews/`) before linking it in the plan; check `git ls-files <path>` for every evidence link before a second machine reads the plan.


### derHeritage-20261214-2 · Byte-exact fixtures across Windows machines

**Source project:** derHeritage

**Observation.** A Haiku executor on Acer committed an LF fixture and tests with a literal `\n` pattern; they passed there (16/16) and failed on main-pc (14/16), where `core.autocrlf=true` checked the fixture out as CRLF. The same conversion would also change the SHA-256 of any committed genealogy file.

**Evidence.** derHeritage HER-01.3, 2026-12-14, PR #3, fix `cbfa373`.

**Apply.** Add `.gitattributes` with `-text` for data fixtures before the first fixture lands; ask executors for line-ending independent tests; the lead runs tests on a second machine before accepting.


### derHeritage-20261214-3 · Orca `--on` cannot reuse a prepared terminal

**Source project:** derHeritage

**Observation.** For a worker on a paired runtime, `worker-start --on` refuses `--terminal` (it always starts a fresh agent) and `--environment` is refused with `agent_server_route_refused`. A terminal prepared with custom flags (no MCP) cannot be used as a remote worker.

**Evidence.** derHeritage HER-01.3, 2026-12-14, Orca 1.4.309.

**Apply.** On a paired runtime start workers with `--on <env> --agent …`, accept inherited MCP and forbid it in the brief, or turn MCP off in the client on that machine beforehand.

### HomeHub-20261211-1 · Premium-рецензенти: доступність перевіряти до старту

**Source project:** HomeHub

Claude Code · Fable 5.2 на підписці власника вимагає окремих платних usage credits: worker зупиняється одразу з помилкою. Devin показує тижневу квоту лише в шапці TUI, тож поріг 60 % видно тільки після створення термінала. Перед пропозицією складу консиліуму перевіряти обидва фактори й заздалегідь називати заміну того самого рівня.


### HomeHub-20261211-2 · Codex без MCP в Orca на Windows

**Source project:** HomeHub

`-c mcp_servers.<name>.enabled=false` для серверів, які додає застосунок Codex (`cua_repl`, `codex_app`), падає з `invalid transport`. Працює так: `--disable apps --disable plugins -c mcp_servers.node_repl.enabled=false`, перевірка — `codex <ті самі прапорці> mcp list`. `record-run.mjs` приймає лише task ID формату `ABC-N.x`, наприклад `CONS-0.R1`.


### HomeHub-20261212-1 · Панель «План» не бачить план поза `plans/plan.md`

**Source project:** HomeHub

`read-plan.mjs` шукає точку входу лише в `plans/plan.md` або в кореневому `plan.md`, а редирект `plan-entry:` підтримує тільки `plans/plan.md`. План із правильними маркерами в іншій теці (`plan/consolidation-20261211/README.md`) панель Orca показувала як «немає плану harness». Виправлення: `plans/plan.md` з індексом, що посилається на файли етапів через `../`. Пропозиція для harness: doctor має попереджати, якщо маркери `plan-index` знайдено поза точкою входу; або дозволити довільний шлях у `plan-entry:`. Також validator вимагає Branch і Worktree для `review`; виконавці мають заповнювати їх, коли переводять задачу в цей стан.


### HomeHub-20261212-2 · SHA у source-map рахувати з робочого дерева Windows

**Source project:** HomeHub

`homehub-core/deployment/source-map.json` тримає SHA-256 файлів робочого дерева на Windows (`core.autocrlf=true`, тобто CRLF). Виконавець, що рахує SHA з git-blob або з LF-копії, отримує розбіжність (так сталося з PR #8 → виправлення #9; записи `homehub-voltage-colour.js` і `homehub-apartment-card.js` досі з LF). У brief виконавця, що змінює розгорнуті файли, явно вказувати, з чого рахувати SHA.


### HomeHub-20261212-3 · Валідатор плану й не-git проєкт; дорогий вивід Orca

**Source project:** HomeHub

Для задач у проєкті без git у стані `active`/`review` писати Branch `no-git`, Worktree `HomeHub`; Evidence — лише посилання на наявний файл. `cd` у Bash переносить cwd сесії — користуватися абсолютними шляхами. Повні JSON-виводи `orca repo list` / `worktree list` і пошук по бандлах Orca швидко з'їдають контекст — одразу фільтрувати.


### HomeHub-20261212-4 · Підагент Claude Code не пише файл звіту

**Source project:** HomeHub

Підагент (Agent tool) записав основний результат `docs/INCIDENTS.md`, але запис `audits/.../REPORT.md` середовище заблокувало («subagents should return findings as text»). У brief підагента просити звіт текстом у відповіді, а файл звіту пише лід під час приймання.


### HomeHub-20261212-5 · SHA для source-map рахувати після merge і checkout

**Source project:** HomeHub

Файл зі змішаними закінченнями рядків (`Run-HomeHubSupervisor.py`) git нормалізує до CRLF при наступному checkout, тож SHA, порахований у гілці до коміту, після merge вже не збігається (знадобився PR #13). Порядок: merge → `checkout main` → рахувати SHA робочого дерева → за потреби виправний коміт → лише тоді копіювати в `runtime/` з перевіркою SHA. Notion також сам перетворює доменні імена в тексті (`Met.no`) на вигадані URL — такі назви брати в inline code.


### HomeHub-20261212-6 · Notion автолінкує entity_id у текстових властивостях

**Source project:** HomeHub

У текстовій властивості бази (напр. «Технічні параметри») `sensor.x_y` без бектиків стає вигаданим посиланням `http://sensor.x`, а перенос рядка — `<br />`. Писати ідентифікатори в бектиках одним рядком і робити readback.


### HomeHub-20261212-7 · Перечитувати картку Notion перед кожним записом, навіть щойно прочитану

**Source project:** HomeHub

За годину між читанням і записом картки INV-135 сесія інвентаря додала зв'язок із другим ноутбуком, а запис властивості «Потребує уточнення» з пам'яті повернув застарілий текст. Перед update_properties робити свіжий fetch саме тієї сторінки й зіставляти зі зміненими зв'язками.


### work-20261219-1 · Worktree removal followed a Windows junction

**Source project:** a work project (local-only install)

**Observation.** Temporary worktrees linked `node_modules` to the main checkout with a junction. `git worktree remove --force` deleted through the junction and emptied the main checkout's `node_modules`.

**Apply.** [Branches and worktrees](core/README.md#branches-and-worktrees): list reparse points and remove the links before removing a worktree; workers install their own dependencies.


### work-20261219-2 · Unremoved leftovers after merges cost the owner's trust in the plan

**Source project:** a work project (local-only install)

**Observation.** Over several sessions, merged work left ten worktrees, 35 local branches, about 1 GB of scratch files, an orphaned terminal and handoffs that contradicted the merged state. The owner stopped trusting the plans.

**Apply.** [Common sense](core/COMMON_SENSE.md) "Clean up after the task": the lead cleans up in the same step as the merge and updates or retires stale handoffs.


### work-20261219-3 · Read an expensive design source once and share the result on disk

**Source project:** a work project (local-only install)

**Observation.** Only some clients had the design connector, and every task read the design again. Calls for a whole frame's structure returned 140k to 1.5M characters, or nothing.

**Apply.** One worker with the connector indexes the frames, crops screenshots locally and writes a spec per section; other briefs point at those files. A research brief first measures the output size of each candidate call on a small and a large sample. The domain details stay in the project.


### work-20261219-4 · Sandboxed workers have no Git credentials

**Source project:** a work project (local-only install)

**Observation.** An HTTPS clone of a private repository failed in a sandboxed worker: the sandbox cannot reach the Git credential manager. The lead also needed the sandbox off for `git fetch` and `push` over HTTPS.

**Apply.** The lead prepares a checkout the worker can read and passes the path ([brief template](core/templates/brief.md), "Working set").


### work-20261219-5 · `source.json` pointed at a stale clone

**Source project:** a work project (local-only install)

**Observation.** The harness clone had moved, but `~/.agent-harness/source.json` still named an old clone that looked valid, so paths derived from it (the usage watcher) were wrong. Only `update-all` rewrites the file.

**Apply.** `doctor` now warns when the clone in `source.json` lacks the commit the project was installed from; run `update-all` from the current clone.


### work-20261220-1 · A worker's "succeeded" content write was broken

**Source project:** a work project (local-only install)

**Observation.** A worker saved pages with a command that stripped backslashes, broke the escapes in the stored block JSON, and reported success. The lead's probe measured only the edited section, so the owner found the damage. A design audit compared numbers only and missed a different icon.

**Apply.** [Checking the result](core/README.md#checking-the-result): check a content write across the whole target; compare a picture of each component.


### work-20261220-2 · Write the acceptance check before the worker starts

**Source project:** a work project (local-only install)

**Observation.** The lead accepted a worker's result through a long turn of small probe, edit and build cycles in its own context.

**Apply.** [Handing over a task](core/README.md#handing-over-a-task): the lead writes the check script with the expected values first; the worker passes it or returns the failing lines.


### work-20261220-3 · A worker stalled three times on a small task

**Source project:** a work project (local-only install)

**Observation.** A Codex worker in a structured shell stopped three times: it read the owner's uncommitted files as a blocker, did not find WP-CLI on its `PATH`, then quit without output.

**Apply.** The brief names the expected dirty files and gives tools by full path; a stalled worker on a small task is finished by the lead, not relaunched ([brief template](core/templates/brief.md)).


### work-20261220-4 · Project-wide fixers and `git stash` collide

**Source project:** a work project (local-only install)

**Observation.** A lint script with `--fix` rewrote 28 unrelated files, and a stash taken to compare with a clean tree failed on pop. A targeted probe missed a 146 px layout regression that before and after box diffs of the real pages caught.

**Apply.** Lint only the files you touched; never stash while a fixer may run; compare whole real pages before and after a layout change.


### work-20261220-5 · Rollover refused the successor's own rollover

**Source project:** a work project (local-only install)

**Observation.** `rollover.mjs` refused a lead's rollover because that lead had itself been launched by the previous rollover within the 120-minute guard. It could not tell "a successor is already running" from "I am the successor". Seen twice; `--force` after `orca agent list` worked.

**Apply.** Fixed: the guard does not apply when the recorded successor session is the caller (`ORCA_AGENT_SESSION_ID`).


### work-20261221-1 · Windows and Orca browser tool notes

**Source project:** a work project (local-only install)

**Observation.** Git Bash rewrote URL path arguments; `orca screenshot --page` captured the active tab; long awaited promises in `orca eval` hung; Orca's browser tabs lost HTTP authentication and site logins after a restart, and a staging session found its tab at 401.

**Apply.** [Orca adapter](scripts/orca/README.md#windows-and-browser-notes).
