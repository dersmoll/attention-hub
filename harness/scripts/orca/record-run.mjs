import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { existsSync, readFileSync, readdirSync, renameSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROLE_STATES, checkPlanTask, journalFolder, journalProfile, registerRun, updateRun, writeAtomic } from "../plan/write-journal.mjs";
import { accountAliases } from "../../registry/schema.mjs";

// Orca adapter: Orca starts and tracks the worker (worker-start, send); this script only adds the run.json
// Orca does not write (core/PLAN_FORMAT.md, "Run journal"). It runs each Orca command once and never retries.
const usage = "Usage from Orca:\n" +
    "  record-run.mjs [--role executor|reviewer|consult] [--mcp none|per-client|explicit [--mcp-servers a,b]] [--no-plan] " +
    "[--class <task-class>] [--tier cheap|main|premium] [--reason <text>] [--ab primary|candidate] [--account <alias>] [--quota-override <why>] " +
    "<plan-root> <task-id> <machine> <agent> <model-or-unknown> -- <orca orchestration worker-start args>\n" +
    "  record-run.mjs follow-up <plan-root> <task-id> <run-id> -- <orca orchestration send args>\n" +
    "  record-run.mjs finish <plan-root> <task-id> <run-id> [-- <--environment|--pairing-code value>]\n" +
    "  record-run.mjs sweep <plan-root> [-- --run <orca-run>]... [--environment <env>] [--since <iso-time>]\n" +
    "      (finish for every open run; start and follow-up do it first; also lists Orca dispatches without a journal record)\n" +
    "A start needs --effort, --class and --tier (also with --terminal), and --reason for an Opus or Astra model. A cheap-tier reviewer is\n" +
    "refused unless it is the --ab candidate; so is a Codex start on an exhausted account without --quota-override.";

// The options the script reads or adds must appear at most once and as "--name value", so what it checks
// is what Orca receives; anything else is refused before Orca is called.
const READ_OPTIONS = ["--to", "--agent", "--task", "--task-title", "--model", "--effort", "--environment", "--on", "--pairing-code", "--json"];

function checkOptions(args) {
    for (const name of READ_OPTIONS) {
        if (args.some(arg => arg.startsWith(name + "="))) throw new Error(`Pass ${name} as "${name} <value>", not ${name}=…`);
        if (args.filter(arg => arg === name).length > 1) throw new Error(`Pass ${name} once`);
    }
}

function option(args, name) {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : undefined;
}

// Later commands must reach the Orca the first one reached: --environment/--pairing-code select it,
// --on only picks the worker's server, and with neither the script pins this machine.
function routing(args) {
    if (option(args, "--pairing-code")) return { add: [], same: ["--pairing-code", option(args, "--pairing-code")] };
    if (option(args, "--environment")) return { add: [], same: ["--environment", option(args, "--environment")] };
    if (args.includes("--on")) return { add: [], same: [] };
    return { add: ["--environment", "local"], same: ["--environment", "local"] };
}

// Once Orca has acted, an error must still carry its receipt so the lead sees what was started or sent.
function keepReceipt(error, receipt) {
    if (receipt && !error.receipt) error.receipt = receipt;
    return error;
}

function result(receipt, what) {
    if (!receipt?.ok || !receipt.result?.dispatchId) {
        const error = new Error(`${what} did not return a dispatch; nothing was recorded`);
        error.response = receipt;
        throw error;
    }
    return receipt.result;
}

// The lead's own address: a chat has a session ID, a terminal a handle.
export function orcaParent(env = process.env) {
    if (!env.ORCA_APP_VERSION) throw new Error("Not inside Orca: ORCA_APP_VERSION is not set");
    const parent = env.ORCA_AGENT_SESSION_ID || env.ORCA_TERMINAL_HANDLE;
    if (!parent) throw new Error("Neither ORCA_AGENT_SESSION_ID nor ORCA_TERMINAL_HANDLE is set");
    return parent;
}

function withoutOption(args, name) {
    const index = args.indexOf(name);
    return index < 0 ? args : [...args.slice(0, index), ...args.slice(index + 2)];
}

// The MCP servers of a run, as the registry wants them: "none", a list of server names, or null (only the lead
// can fill it). per-client: claude = the user's own configuration; codex = the enabled servers of the local
// `codex mcp list --json`. Orca takes no per-launch MCP flags, so those lists describe the local default only:
// a start routed elsewhere (--on, --environment, --pairing-code), attached to a terminal, or whose confirmed
// agent differs from the one named gets null plus a note instead of a guess.
export function parseCodexMcpList(out) {
    const servers = JSON.parse(out);
    if (!Array.isArray(servers)) throw new Error("codex mcp list is not a list");
    return servers.filter(server => {
        if (!server || typeof server !== "object" || typeof server.name !== "string" || !server.name.trim() ||
            typeof server.enabled !== "boolean") throw new Error("codex mcp list has a malformed entry");
        return server.enabled;
    }).map(server => server.name).sort();
}

// A fixed argv (no user-supplied values), so the Windows shell, needed for codex's .cmd shim, cannot split anything.
export const CODEX_MCP_ARGS = ["mcp", "list", "--json"];

// How to run the configured executable. On Windows a .exe/.com runs directly (no shell, so a path with spaces
// is fine); a .cmd/.bat shim, or a bare name that resolves to one, needs cmd.exe, and a path is quoted for it.
export function codexInvocation(command, platform = process.platform) {
    if (platform !== "win32") return { command, shell: false };
    if (/\.(exe|com)$/i.test(command)) return { command, shell: false };
    return { command: /[\\/]/.test(command) || /\s/.test(command) ? `"${command}"` : command, shell: true };
}

// The probe runs from a neutral directory outside any project, so it returns only the user-level list and
// executes nothing in a checkout. os.tmpdir() rather than the home directory: ~/.codex/config.toml is the user
// layer itself, and a probe started in the home directory could treat it as a project layer.
export function listCodexMcp(exec = execFileSync, env = process.env, platform = process.platform, cwd = os.tmpdir()) {
    const { command, shell } = codexInvocation(env.CODEX_CLI_COMMAND || "codex", platform);
    return parseCodexMcpList(exec(command, CODEX_MCP_ARGS,
        { encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "ignore"], shell, cwd }));
}

const sameFile = (a, b) => {
    try { const x = statSync(a); const y = statSync(b); return x.ino !== 0 && x.ino === y.ino && x.dev === y.dev; } catch { return false; }
};

// A project-level Codex config in the worker's directory or any ancestor changes its servers, which the probe
// cannot see. Only existence is checked (nothing parsed or run); the user-level ~/.codex/config.toml is not a project layer.
export function findProjectConfig(dir, home = os.homedir()) {
    const userConfig = path.join(home, ".codex", "config.toml");
    for (let current = path.resolve(dir); ; current = path.dirname(current)) {
        const file = path.join(current, ".codex", "config.toml");
        if (existsSync(file) && !sameFile(file, userConfig)) return file;
        if (path.dirname(current) === current) return null;
    }
}

const NOT_LOCAL_DEFAULT = ["--on", "--pairing-code", "--terminal"];
const isLocalSelector = (args) => {
    const index = args.indexOf("--environment");
    return index < 0 || args[index + 1] === "local";
};
const isDirectory = (dir) => { try { return statSync(dir).isDirectory(); } catch { return false; } };

export function resolveMcp({ mcp, servers = null, agent, confirmedAgent, startArgs, workspace = null, readCodexMcp = listCodexMcp, home = os.homedir() }) {
    if (mcp === "none") return { mcp: "none" };
    if (mcp === "explicit") return { mcp: servers };
    const unread = (why) => ({ mcp: null, mcp_note: `fill mcp: ${why}` });
    const client = String(agent).toLowerCase();
    if (NOT_LOCAL_DEFAULT.some(name => startArgs.includes(name)) || !isLocalSelector(startArgs)) {
        return unread("the worker is not a plain local launch (--on/--environment/--pairing-code/--terminal), so its servers were not read");
    }
    if (String(confirmedAgent ?? "").toLowerCase() !== client) return unread(`Orca launched ${confirmedAgent ?? "an unknown agent"}, not ${agent}`);
    if (client === "claude") return { mcp: ["user-config"] };
    if (client === "codex") {
        if (!workspace || !isDirectory(workspace)) return unread("the worker's directory is unknown or not readable on this machine, so its servers were not read");
        if (findProjectConfig(workspace, home)) {
            return unread("the worker has a project-level Codex config (.codex/config.toml in its directory or above), which the server list does not cover");
        }
        try {
            const names = readCodexMcp();
            return { mcp: names.length ? names : "none" };
        } catch { /* falls through to the note */ }
    }
    return unread(`the server list of ${agent} could not be read`);
}

// --mcp-servers a,b : the explicit list; only with --mcp explicit.
export function parseServers(value) {
    const names = String(value ?? "").split(",").map(name => name.trim());
    if (!names.length || names.some(name => !name || name === "none")) throw new Error("--mcp-servers needs a comma-separated list of server names");
    return names;
}

const TIERS = ["cheap", "main", "premium"];
// A/B arm of a run on a real task (registry/EXPERIMENTS.md, "Trying candidates on real tasks").
const AB_ARMS = ["primary", "candidate"];

// The model line of a start: effort, class and tier are always given, a costly model always has a reason
// (optional otherwise, stored when given). Checked before Orca is called; stored in run.json as "choice".
function modelLine({ startArgs, model, role, taskClass, tier, reason, ab = null }) {
    const effort = option(startArgs, "--effort") ?? null;
    const chosen = option(startArgs, "--model") ?? (model === "unknown" ? null : model);
    const why = String(reason ?? "").trim() || null;
    const missing = [];
    if (!effort) missing.push("--effort <level> (with --terminal it is only recorded)");
    if (!String(taskClass ?? "").trim()) missing.push("--class <task-class>");
    if (!tier) missing.push(`--tier <${TIERS.join("|")}>`);
    else if (!TIERS.includes(tier)) throw new Error(`--tier must be one of ${TIERS.join(", ")}; nothing was started`);
    if (chosen && /opus|astra/i.test(chosen) && !why) missing.push(`--reason "<why ${chosen}>" (Opus and Astra need one)`);
    if (missing.length) throw new Error(`Model line incomplete, missing: ${missing.join("; ")}. Nothing was started.`);
    if (ab !== null && !AB_ARMS.includes(ab)) throw new Error(`--ab must be one of ${AB_ARMS.join(", ")}; nothing was started`);
    // Cheap models miss most defects (registry/ROUTING.md); as a candidate they only shadow the primary reviewer.
    if (role === "reviewer" && tier === "cheap" && ab !== "candidate") {
        throw new Error("A cheap-tier model does not review: use --tier main, or --ab candidate for a shadow review next to the primary. Nothing was started.");
    }
    return { class: taskClass.trim(), tier, model: chosen, effort, reason: why, ...(ab ? { ab } : {}) };
}

// Reads the Codex quota with the watcher of the harness source, which projects do not have a copy of.
export function readQuota(env = process.env) {
    const candidates = [fileURLToPath(new URL("../watch.mjs", import.meta.url))];
    try {
        const home = env.AGENT_HARNESS_HOME || path.join(os.homedir(), ".agent-harness");
        candidates.push(path.join(JSON.parse(readFileSync(path.join(home, "source.json"), "utf8")).path, "scripts", "watch.mjs"));
    } catch { /* no registered source: the caller warns */ }
    const script = candidates.find(file => existsSync(file));
    if (!script) throw new Error("no harness source on this machine");
    // An Orca chat points these at its own account; without them "default" is the system home, as Orca means it.
    const { CODEX_HOME, ...plain } = env;
    // One hung account may take 20 s before the watcher goes on to the next.
    const out = spawnSync(process.execPath, [script, "--json", "--active-hours", "0", "--no-network"],
        { encoding: "utf8", timeout: 60000, windowsHide: true, env: plain, maxBuffer: 16 * 1024 * 1024 });
    if (out.status !== 0) throw new Error(String(out.error?.message ?? out.stderr ?? "watch.mjs failed").trim().split("\n")[0]);
    return JSON.parse(out.stdout).quotas;
}

// A run that hits the limit stops without a report, so an account at the "stop" level of registry/watch.json is
// refused. The check never blocks on a reading it could not make: it warns. The Claude quota is not requested (the owner
// turned that off: it is an unofficial use of the token), so a Claude start only gets a reminder. Luna is what "stop" still allows on Codex.
export function checkQuota({ agent, model, account, accountId = null, override = null, read, warn = console.error }) {
    const client = String(agent).toLowerCase().replace(/^claude-code$/, "claude");
    if (!read) return;
    if (client === "claude") return warn("note: the Claude quota is not read by a script; check /usage in the client before a long run");
    if (client !== "codex" || /luna/i.test(model ?? "")) return;
    let found = null;
    let problem = "no reading for this account";
    try {
        const readings = read().filter(quota => quota.client === client);
        // The watcher lists the homes of an account: "orca:<first 8 of the Orca account id>" or "default". The plan name
        // (team, plus) is the fallback.
        const home = accountId === "system" ? "default" : accountId ? `orca:${accountId.slice(0, 8)}` : null;
        found = readings.find(quota => home && quota.homes?.includes(home)) ?? readings.find(quota => `${client}-${quota.account}` === account);
        if (found && (found.error || found.level === "unknown")) [problem, found] = [found.error ?? problem, null];
    } catch (error) { problem = error.message; }
    if (!found) return warn(`warning: quota of ${account ?? client} not checked: ${problem}`);
    if (found.level !== "stop") return;
    const used = `${client} ${found.account}: 5 h ${found.windows?.five_hour?.used ?? "?"}%, week ${found.windows?.week?.used ?? "?"}%`;
    if (override) return warn(`warning: started on an exhausted account (${used}): ${override}`);
    throw new Error(`Quota is at the stop level (${used}). Take another account or a reserve of the same tier, wait for the reset, or pass --quota-override "<why>". Nothing was started.`);
}

export function startRun({ root, taskId, machine, agent, model, role = "executor", mcp = "per-client", mcpServers = null, plan = true,
    taskClass = null, tier = null, reason = null, ab = null, account = null, quotaOverride = null, quota = null, startArgs, orca, env = process.env, now = Date.now, readCodexMcp }) {
    if (!ROLE_STATES[role] || !["none", "per-client", "explicit"].includes(mcp) || !root || !taskId || !machine ||
        !agent || !model || !startArgs?.length) throw new Error(usage);
    const parent = orcaParent(env);
    const profileId = journalProfile(env);
    if (plan) checkPlanTask(root, taskId, role, machine, env);
    checkOptions(startArgs);
    const choice = modelLine({ startArgs, model, role, taskClass, tier, reason, ab });
    if (quotaOverride !== null && !String(quotaOverride).trim()) throw new Error("--quota-override needs a reason; nothing was started");
    if (quotaOverride) choice.quota_override = quotaOverride.trim();
    const asked = option(startArgs, "--agent") ?? agent;
    if (account !== null) checkAccount(account, asked);
    // Orca takes no --effort with --terminal: it is recorded only.
    if (startArgs.includes("--terminal")) startArgs = withoutOption(startArgs, "--effort");
    const title = option(startArgs, "--task-title") ?? `${taskId} ${role}`;
    const args = ["orchestration", "worker-start", ...startArgs];
    // A new Task gets the task ID in its title; --task reuses an existing one.
    if (!startArgs.includes("--task-title") && !startArgs.includes("--task")) args.push("--task-title", title);
    const route = routing(startArgs);
    args.push(...route.add);
    if (!startArgs.includes("--json")) args.push("--json");
    const folder = journalFolder(root, taskId, profileId);
    if ((mcp === "explicit") !== Boolean(mcpServers)) {
        throw new Error("--mcp explicit needs --mcp-servers <a,b> and --mcp-servers is only for --mcp explicit; nothing was started");
    }
    if (quota && route.same[1] === "local") {
        const accountId = activeAccountId({ orca, agent: asked });
        const known = accountOf({ agent: asked, machine_alias: machine, orca: { account_id: accountId, account } }).account;
        checkQuota({ agent: asked, model: choice.model, account: known, accountId, override: choice.quota_override, read: quota });
    } else if (quota) console.error("warning: quota not checked: the worker runs on another machine, read it there");
    warnSkipped(sweep({ root, orca, env }));
    let receipt;
    try {
        const record = registerRun(folder, (id) => {
            const started = now();
            receipt = orca(args);
            const start = result(receipt, "worker-start");
            const shown = result(orca(["orchestration", "worker-show", "--dispatch", start.dispatchId,
                ...route.same, "--json"]), "worker-show");
            if (shown.dispatchId !== start.dispatchId || shown.runId !== start.runId || shown.state === "failed") {
                throw new Error("Could not verify the new worker " + start.dispatchId);
            }
            // Orca's receipt names the agent, model and effort it launched; the arguments are the fallback.
            const effort = start.effort ?? choice.effort;
            const requested = start.model ?? option(startArgs, "--model") ?? (model === "unknown" ? null : model);
            // account list rejects --environment/--pairing-code, so only a worker on this host's Orca is read
            // (no selector and --environment local are the same host).
            const accountId = route.same[1] === "local" ? activeAccountId({ orca, agent: start.agent ?? asked }) : null;
            const workspace = String(shown.workspace ?? start.workspace ?? "").split("::").pop() || null;
            return {
                task_id: taskId, run_id: id, env: "orca", machine_alias: machine, agent: start.agent ?? asked, model: null,
                ...(profileId ? { profile_id: profileId } : {}),
                requested_model: requested,
                ...(effort ? { requested_effort: effort } : {}),
                role, ...resolveMcp({ mcp, servers: mcpServers, agent, confirmedAgent: start.agent, startArgs, workspace, readCodexMcp }), choice,
                terminal: "dispatch:" + start.dispatchId,
                parent, label: title, created_ms: started,
                cwd: workspace,
                started_at: new Date(started).toISOString(),
                orca: {
                    version: env.ORCA_APP_VERSION, run: start.runId, task: start.taskId, dispatch: start.dispatchId,
                    mode: start.mode ?? null, session: start.terminal ?? null, follow_ups: [],
                    ...(accountId ? { account_id: accountId } : {}),
                    // Orca may report another agent than asked for (a reused terminal): an alias of the wrong client is dropped.
                    ...(account && accountAliases(start.agent ?? asked).includes(account) ? { account } : {}),
                    // A non-secret selector so later settlement reaches the same Orca; a pairing code is never stored.
                    ...(route.same[0] === "--environment" ? { environment: route.same[1] } : {}),
                    ...(startArgs.includes("--on") && !route.same.length ? { on: option(startArgs, "--on") } : {}),
                    ...(route.same[0] === "--pairing-code" ? { route: "pairing-code" } : {}),
                },
            };
        });
        return { record, receipt };
    } catch (error) {
        throw keepReceipt(error, receipt);
    }
}

// send to a settled worker opens a follow-up Task with a new dispatch: keep it next to the first one.
// The run is checked, the message sent and the record updated under the task's journal lock.
export function followUp({ root, taskId, runId, sendArgs, orca, env = process.env, now = Date.now }) {
    if (!root || !taskId || !runId || !sendArgs?.length) throw new Error(usage);
    orcaParent(env);
    checkOptions(sendArgs);
    const folder = journalFolder(root, taskId, journalProfile(env));
    warnSkipped(sweep({ root, orca, env }));
    const args = ["orchestration", "send", ...sendArgs, ...routing(sendArgs).add];
    if (!sendArgs.includes("--json")) args.push("--json");
    let receipt;
    try {
        const record = updateRun(folder, runId, (run) => {
            const dispatches = [run.orca?.dispatch, ...(run.orca?.follow_ups ?? []).map(item => item.dispatch)];
            const to = option(sendArgs, "--to") ?? "";
            if (run.task_id !== taskId || run.env !== "orca" || !to.startsWith("dispatch:") ||
                !dispatches.includes(to.slice("dispatch:".length))) {
                throw new Error(`--to must be dispatch:<id> of run ${runId} (${dispatches.join(", ")}); nothing was sent`);
            }
            receipt = orca(args);
            const sent = receipt?.result;
            if (!receipt?.ok) throw new Error("send failed; nothing was recorded");
            // A message to a busy worker is mail, not a follow-up Task: nothing to record.
            if (!sent?.dispatchId || !sent.followUpOf) return null;
            if (!dispatches.includes(sent.followUpOf)) {
                throw new Error(`Follow-up ${sent.dispatchId} is of ${sent.followUpOf}, not of run ${runId}`);
            }
            // The settled completion belongs to the dispatch that produced it: keep it under that dispatch.
            const settled = run.orca.outcome_dispatch === latestDispatch(run);
            const base = settled ? archiveCompletion(run) : run;
            if (settled) {
                // Orca already accepted the follow-up: a draft that cannot be archived must not lose the new dispatch.
                try { archiveDraft(folder, runId, run.orca.outcome_dispatch); }
                catch (error) { console.error(`warning: could not archive the draft of ${run.orca.outcome_dispatch}: ${error.message}`); }
            }
            return { ...base, orca: { ...base.orca, follow_ups: [...(base.orca.follow_ups ?? []),
                { dispatch: sent.dispatchId, task: sent.taskId ?? null, of: sent.followUpOf, at: new Date(now()).toISOString() }] } };
        });
        return { record, receipt };
    } catch (error) {
        throw keepReceipt(error, receipt);
    }
}

const CATALOG_FILE = fileURLToPath(new URL("../../registry/catalog.json", import.meta.url));
const CATALOG_CLIENT = { claude: "claude-code" };

// Orca runs record the client version as "orca-<major.minor>" (Orca's own version, as the earlier records do);
// null when run.json has no usable orca.version (legacy runs).
export function clientVersion(run) {
    const match = /^v?(\d+)\.(\d+)(?:\.|$)/.exec(String(run.orca?.version ?? ""));
    return run.env === "orca" && match ? `orca-${match[1]}.${match[2]}` : null;
}

// The account alias comes from the Orca account id stored at start (run.orca.account_id, "system" = no active Orca
// account), mapped through the catalog's per-machine "recognise" lists; --account (run.orca.account) fills in when
// no id was read or the id is not in the catalog. A client with one alias fills without the id. Anything else stays null with a hint (an unknown id is named in it).
const unknownAlias = (agent) => String(agent ?? "").toLowerCase().replace(/^claude(-code)?$/, "claude") + "-unknown";

function catalogAccounts(agent, catalogFile = CATALOG_FILE) {
    let client = null;
    try {
        const clients = JSON.parse(readFileSync(catalogFile, "utf8")).clients ?? {};
        const name = String(agent ?? "").toLowerCase();
        client = clients[CATALOG_CLIENT[name] ?? name] ?? null;
    } catch { /* no catalog: the lead fills it */ }
    return client?.accounts && typeof client.accounts === "object" && !Array.isArray(client.accounts) ? client.accounts : {};
}

// --account: the alias the lead read on the worker's machine, held to the registry's own rule for this client
// (without catalog accounts only <client>-unknown). Checked before Orca is called.
function checkAccount(account, agent) {
    const known = accountAliases(agent);
    if (!known.includes(account)) throw new Error(`--account must be one of ${known.join(", ")}; nothing was started`);
}

// The worker runs on another Orca host, whose accounts this host cannot list.
const isRemote = (run) => Boolean(run.orca?.on || run.orca?.route === "pairing-code" ||
    (run.orca?.environment && run.orca.environment !== "local"));

export function accountOf(run, catalogFile = CATALOG_FILE) {
    const accounts = catalogAccounts(run.agent, catalogFile);
    const aliases = Object.keys(accounts);
    const id = run.orca?.account_id ?? null;
    if (id) {
        const machine = run.machine_alias;
        const found = aliases.find(alias => (accounts[alias]?.recognise?.[machine] ?? []).includes(id));
        if (found) return { account: found };
        if (run.orca.account) return { account: run.orca.account };
        return { account: null, hint: `Orca account ${id} of this ${run.agent} run is not in the catalog for ${machine}; set the alias (${aliases.join(", ")}) or ${unknownAlias(run.agent)}` };
    }
    if (run.orca?.account) return { account: run.orca.account };
    if (aliases.length === 1) return { account: aliases[0] };
    if (aliases.length && isRemote(run)) return { account: null, hint: `the worker ran on another Orca host (${run.machine_alias}), whose accounts are not read; ` +
        `run "orca account list --agent ${run.agent}" there and set one of ${aliases.join(", ")} (next time pass --account), or ${unknownAlias(run.agent)}` };
    return { account: null, hint: aliases.length
        ? `the catalog lists several ${run.agent} accounts (${aliases.join(", ")}); set the one this run used`
        : `the catalog lists no account for ${run.agent}; set the account this run used` };
}

// The active Orca account of the launched agent on this host: its id, "system" when none is active, or null when
// Orca cannot say (the call fails, an unknown shape).
const ACCOUNT_LOOKUP_MS = 5000;

export function activeAccountId({ orca, agent }) {
    try {
        const receipt = orca(["account", "list", "--agent", agent, "--json"], { timeout: ACCOUNT_LOOKUP_MS });
        // Orca 1.4 puts the fields directly under result for a filtered call; an unfiltered one nests them by agent.
        const result = receipt?.ok ? receipt.result : null;
        const entry = result?.[agent] ?? (result && ("activeAccountId" in result || "activeAccountIdsByRuntime" in result) ? result : null);
        if (!entry || typeof entry !== "object") return null;
        const id = entry.activeAccountIdsByRuntime?.host ?? entry.activeAccountId ?? null;
        return typeof id === "string" && id ? id : "system";
    } catch { return null; }
}

// The registry record as far as run.json knows it (null = only the lead can fill it: quality, interventions,
// the accepted outcome, ...); add-run.mjs merges it over run.json (--accept). "_fill" maps a null field to a hint
// for the lead; add-run.mjs drops it from the record and refuses while a hinted field is still null.
export function draftRecord(run, { root, runFile, folderRelative }) {
    const seconds = run.started_at && run.finished_at ? Math.max(0, Math.round((Date.parse(run.finished_at) - Date.parse(run.started_at)) / 1000)) : null;
    const choice = run.choice ?? {};
    const mcpKnown = run.mcp === "none" || Array.isArray(run.mcp);
    const version = clientVersion(run);
    const { account, hint } = accountOf(run);
    const fill = {
        ...(version ? {} : { client_version: "the run has no Orca version; set the client version" }),
        ...(account ? {} : { account: hint }),
        ...(mcpKnown ? {} : { mcp: String(run.mcp_note ?? "fill mcp: the MCP servers of this run").replace(/^fill mcp: /, "") }),
    };
    return {
        task_class: choice.class ?? null,
        ...(choice.ab ? { ab: choice.ab } : {}),
        task_ref: `project:${path.basename(path.resolve(root))}/${run.task_id}`,
        brief_version: null,
        client: run.agent,
        client_version: version,
        requested: { model: run.requested_model ?? choice.model ?? null, effort: run.requested_effort ?? choice.effort ?? null },
        confirmed: run.confirmed ?? null,
        account,
        quota: null,
        // Legacy runs stored "per-client": not a schema value, so the lead fills it.
        mcp: mcpKnown ? run.mcp : null,
        outcome: null,
        wall_time_s: seconds,
        time_to_accept_s: null,
        interventions: null,
        quality: null,
        tokens: null,
        cost: null,
        evidence: { machine: run.machine_alias, path: folderRelative },
        calibration: false,
        ...(Object.keys(fill).length ? { _fill: fill } : {}),
    };
}

// Reads how the last dispatch of the run ended (worker_done in the run's inbox) and records it in run.json,
// plus a draft registry record next to it. The lead fills what only it can judge and confirms with add-run.mjs.
// Open = not settled yet for its latest dispatch (a follow-up reopens a finished run).
function latestDispatch(run) {
    return run.orca?.follow_ups?.length ? run.orca.follow_ups.at(-1).dispatch : run.orca?.dispatch;
}

const COMPLETION_FIELDS = ["outcome", "finished_at", "report_path", "files_modified", "confirmed"];

// Completion fields describe one dispatch: move them under orca.completions[<dispatch>] before another begins.
function archiveCompletion(run) {
    const done = {};
    const rest = { ...run };
    for (const field of COMPLETION_FIELDS) {
        if (field in run) { done[field] = run[field]; delete rest[field]; }
    }
    if (!Object.keys(done).length) return run;
    const key = run.orca.outcome_dispatch ?? "unknown";
    return { ...rest, orca: { ...run.orca, completions: { ...(run.orca.completions ?? {}), [key]: done } } };
}

function archiveDraft(folder, runId, dispatchId) {
    const file = path.join(folder, runId, "run-record.draft.json");
    if (existsSync(file)) renameSync(file, path.join(folder, runId, `run-record.draft.${dispatchId}.json`));
}

const isoTime = (value) => value ? new Date(/Z$|[+-]\d\d:\d\d$/.test(value) ? value : value.replace(" ", "T") + "Z").toISOString() : null;

// How the dispatch ended: its worker_done mail when the inbox still has it, otherwise Orca's own dispatch state
// (completed/failed without details). Returns null while the worker is still running.
function completionOf(run, dispatchId, route, orca) {
    const inbox = orca(["orchestration", "inbox", "--run", run.orca.run, "--limit", "500", "--full", ...route, "--json"]);
    if (!inbox?.ok) throw new Error("inbox failed; nothing was recorded");
    const mail = (inbox.result?.messages ?? []).map((message) => {
        let payload = {};
        try { payload = typeof message.payload === "string" ? JSON.parse(message.payload) : message.payload ?? {}; } catch { /* no payload */ }
        return { message, payload };
    }).filter(({ message, payload }) => message.type === "worker_done" && payload.dispatchId === dispatchId).at(-1);
    if (mail) {
        return { source: "worker_done", outcome: mail.payload.outcome ?? null, at: isoTime(mail.message.created_at),
            reportPath: mail.payload.reportPath, filesModified: mail.payload.filesModified, runtime: mail.payload.workerSettings?.runtime };
    }
    const shown = orca(["orchestration", "worker-show", "--dispatch", dispatchId, "--full", ...route, "--json"]);
    const dispatch = shown?.result?.dispatch;
    const outcome = { completed: "succeeded", failed: "failed" }[dispatch?.status];
    if (!outcome) return null;
    return { source: "worker-show", outcome, at: isoTime(dispatch.completedAt) };
}

// Route of a run's later Orca calls; null when it was started with a pairing code (never stored).
function routeOf(run) {
    if (run.orca.route === "pairing-code") return null;
    if (run.orca.environment) return ["--environment", run.orca.environment];
    if (run.orca.on) return [];
    return ["--environment", "local"];
}

// Fills the outcome of every open Orca run in the journal that Orca reports settled; the rest stay as they are.
// Runs on every start and follow-up and on demand, so a missed worker_done wake is caught later. Never throws.
// Start and follow-up catch up first; a run it cannot settle by itself is named on stderr, not silently left open.
function warnSkipped(result) {
    for (const note of result.skipped) console.error("skipped " + note);
}

export function sweep({ root, orca, env = process.env }) {
    const settled = [];
    const failed = [];
    const skipped = [];
    let base;
    try { base = path.dirname(journalFolder(root, "X-0.0", journalProfile(env))); } catch { return { settled, failed, skipped }; }
    if (!existsSync(base)) return { settled, failed, skipped };
    for (const entry of readdirSync(base, { withFileTypes: true })) {
        const indexFile = path.join(base, entry.name, "runs.json");
        if (!entry.isDirectory() || !existsSync(indexFile)) continue;
        let ids;
        try { ids = JSON.parse(readFileSync(indexFile, "utf8")); } catch { continue; }
        for (const runId of Array.isArray(ids) ? ids : []) {
            const name = `${entry.name}/${runId}`;
            try {
                const run = JSON.parse(readFileSync(path.join(base, entry.name, runId, "run.json"), "utf8"));
                if (run.env !== "orca" || !run.orca?.run || run.orca.outcome_dispatch === latestDispatch(run)) continue;
                if (finishRun({ root, taskId: entry.name, runId, orca, env }).settled) settled.push(name);
            } catch (error) {
                if (error.code === "needs_selector") {
                    skipped.push(`${name}: started with a pairing code (not stored); settle it with: node ${selfScript} finish ${quotedPath(root)} ${entry.name} ${runId} -- --pairing-code <code>`);
                } else if (error.code !== "not_finished") failed.push(`${name}: ${error.message}`);
            }
        }
    }
    return { settled, failed, skipped };
}

// Dispatch ids a run.json knows: the first one, follow-ups, the settled one and archived completions. Reads the
// task folders' run.json files as well as the runs.json index (the index is written after run.json).
function recordedDispatches(root, env) {
    const known = new Set();
    // run.json files that exist but cannot be read or parsed: they may hold dispatches this scan cannot see.
    known.unreadable = [];
    const base = path.dirname(journalFolder(root, "X-0.0", journalProfile(env)));
    if (!existsSync(base)) return known;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const folder = path.join(base, entry.name);
        const ids = new Set();
        try {
            const index = JSON.parse(readFileSync(path.join(folder, "runs.json"), "utf8"));
            for (const id of Array.isArray(index) ? index : []) ids.add(id);
        } catch { /* no index yet, or unreadable: the folders below still count */ }
        for (const sub of readdirSync(folder, { withFileTypes: true })) if (sub.isDirectory()) ids.add(sub.name);
        for (const runId of ids) {
            const file = path.join(folder, runId, "run.json");
            if (!existsSync(file)) continue;
            try {
                const run = JSON.parse(readFileSync(file, "utf8"));
                if (run.env !== "orca" || !run.orca) continue;
                for (const id of [run.orca.dispatch, run.orca.outcome_dispatch, ...(run.orca.follow_ups ?? []).map(item => item.dispatch),
                    ...Object.keys(run.orca.completions ?? {})]) if (id) known.add(id);
            } catch { known.unreadable.push(file); }
        }
    }
    return known;
}

const CHECK_CALL_MS = 15000;
const CHECK_BUDGET_MS = 90000;
const CHECK_PAGES = 50;
const MAX_ANCESTRY = 20;

// Orca dispatches with no journal record. A dispatch can lack one because it was started without record-run
// (worker-start or dispatch used directly), but also because a wrapper start failed or could not be verified,
// so this is a lead's prompt to look, not proof. Read-only, bounded, never throws.
// Recorded = its id, or an ancestor in its followUpOf chain, is in a run.json (retryOf links are not followed:
// a retry is its own attempt). Scope: the Runs in `runs` (--run), else the Run bound to the caller (every Run
// when it is bound to none). `since` (ISO time) drops dispatches created before it. `complete:false` with
// `incomplete` reasons says what could not be seen: pages left over, unverified dates, an exhausted budget.
export function unrecordedDispatches({ root, orca, env = process.env, runs = [], since = null, environment = null,
    callMs = CHECK_CALL_MS, budgetMs = CHECK_BUDGET_MS, clock = Date.now }) {
    const none = (note) => ({ unrecorded: [], unverified: [], skipped: note, checked: 0, complete: false, incomplete: [note] });
    try {
        if (!env.ORCA_APP_VERSION) return none("not an Orca lead (ORCA_APP_VERSION is not set); dispatches without a journal record are not checked");
        const cutoff = since ? Date.parse(since) : null;
        if (since && Number.isNaN(cutoff)) return none(`--since ${since} is not a time; dispatches without a journal record are not checked`);
        const route = environment ? ["--environment", environment] : [];
        const deadline = clock() + budgetMs;
        const incomplete = [];
        const call = (args) => {
            const left = deadline - clock();
            if (left <= 0) { const error = new Error("time budget used up"); error.budget = true; throw error; }
            return orca(args, { timeout: Math.min(callMs, left) });
        };
        let before;
        try { before = recordedDispatches(root, env); } catch (error) { return none(`journal could not be read (${error.message}); dispatches without a journal record are not checked`); }

        const listed = new Map();
        for (const run of runs.length ? [...new Set(runs)] : [null]) {
            let cursor = null;
            for (let page = 0; ; page++) {
                if (page >= CHECK_PAGES) { incomplete.push(`listing of ${run ?? "the caller's scope"} stopped after ${CHECK_PAGES} pages; older dispatches were not seen`); break; }
                let out;
                try {
                    out = call(["orchestration", "worker-list", ...(run ? ["--run", run] : []), "--limit", "100",
                        ...(cursor ? ["--cursor", cursor] : []), ...route, "--json"]);
                    if (!out?.ok) throw new Error(out?.error?.message ?? "worker-list failed");
                } catch (error) {
                    if (!listed.size && !incomplete.length) return none(`Orca could not be read (${String(error.message).split("\n")[0]}); dispatches without a journal record are not checked`);
                    incomplete.push(`listing stopped early (${String(error.message).split("\n")[0]})`);
                    break;
                }
                for (const row of out.result?.workers ?? []) if (row.dispatchId && !listed.has(row.dispatchId)) listed.set(row.dispatchId, { row, scope: run });
                cursor = out.result?.nextCursor;
                if (!cursor) break;
            }
        }

        // Details (ancestry, agent, model, time): newest first within a scope, only for rows the journal does not hold.
        const details = new Map();
        let detailFailures = 0;
        let budgetStop = false;
        const detail = (id) => {
            if (details.has(id)) return details.get(id);
            if (budgetStop) return null;
            let got = null;
            try {
                const shown = call(["orchestration", "worker-show", "--dispatch", id, "--full", ...route, "--json"]);
                if (shown?.ok === false || !shown?.result?.dispatch) throw new Error("no detail");
                got = { dispatch: shown.result.dispatch, launch: shown.result.worker?.startOptions?.launch ?? null };
            } catch (error) {
                if (error.budget) budgetStop = true; else detailFailures += 1;
            }
            details.set(id, got);
            return got;
        };
        const startOf = (d) => {
            const value = d?.dispatch?.createdAt ?? d?.dispatch?.dispatchedAt;
            if (!value) return null;
            const text = String(value);
            const ms = Date.parse(/Z$|[+-]\d\d:\d\d$/.test(text) ? text : text.replace(" ", "T") + "Z");
            return Number.isNaN(ms) ? null : ms;
        };
        const olderScopes = new Set();
        const pending = [];
        for (const { row, scope } of listed.values()) {
            if (before.has(row.dispatchId)) continue;
            if (cutoff !== null && olderScopes.has(scope)) continue;
            const d = detail(row.dispatchId);
            if (cutoff !== null && d && startOf(d) !== null && startOf(d) < cutoff) { olderScopes.add(scope); continue; }
            pending.push(row);
        }
        // Ancestors that are not listed themselves are looked up too.
        const chainOf = (id) => {
            const chain = [];
            let current = id;
            let walked = 0;
            for (; walked < MAX_ANCESTRY && current; walked++) {
                const parent = detail(current)?.dispatch?.followUpOf ?? null;
                if (!parent) { current = null; break; }
                chain.push(parent);
                current = parent;
            }
            // Stopped by the cap with the chain still going: the older ancestors were not checked.
            chain.capped = Boolean(current) && walked >= MAX_ANCESTRY && Boolean(detail(current)?.dispatch?.followUpOf);
            return chain;
        };
        const ancestry = new Map(pending.map(row => [row.dispatchId, chainOf(row.dispatchId)]));

        // The journal is read again after Orca was asked: a start committed in between must not warn.
        let after;
        try { after = recordedDispatches(root, env); } catch (error) { incomplete.push(`journal could not be re-read (${error.message})`); after = before; }
        const unrecorded = [];
        const unverified = [];
        const unreadable = [...new Set([...(before.unreadable ?? []), ...(after.unreadable ?? [])])];
        let unverifiedDates = 0;
        let capped = 0;
        for (const row of pending) {
            const chain = ancestry.get(row.dispatchId);
            if (after.has(row.dispatchId) || chain.some(id => after.has(id))) continue;
            const d = details.get(row.dispatchId) ?? null;
            const ms = startOf(d);
            if (ms === null) unverifiedDates += 1;
            // Not matched, but the match could be hidden (unreadable run.json, ancestry cap): not reported as missing.
            const target = unreadable.length || chain.capped ? unverified : unrecorded;
            if (chain.capped) capped += 1;
            target.push({
                dispatch: row.dispatchId, task: row.taskId ?? null, run: d?.dispatch?.runId ?? null, state: row.state ?? null,
                agent: d?.launch?.effective?.agent ?? d?.launch?.requested?.agent ?? null,
                model: d?.launch?.effective?.model ?? d?.launch?.requested?.model ?? null,
                started_at: ms === null ? null : new Date(ms).toISOString(),
                ...(d?.dispatch?.followUpOf ? { follow_up_of: d.dispatch.followUpOf } : {}),
            });
        }
        if (budgetStop) incomplete.push(`time budget (${Math.round(budgetMs / 1000)}s) used up; remaining dispatches were not inspected`);
        if (detailFailures) incomplete.push(`${detailFailures} dispatch detail read(s) failed; their agent, date and follow-up links are unknown`);
        if (unverifiedDates) incomplete.push(`${unverifiedDates} dispatch(es) have no verified start time` + (cutoff !== null ? ", so --since could not exclude them" : ""));
        if (capped) incomplete.push(`${capped} dispatch(es) have a follow-up chain longer than ${MAX_ANCESTRY}; their older ancestors were not checked (listed as unverified, not as missing)`);
        if (unreadable.length) incomplete.push(`unreadable journal file(s): ${unreadable.join(", ")}; unmatched dispatches are listed as unverified, not as missing`);
        return { unrecorded, unverified, skipped: null, checked: listed.size, complete: incomplete.length === 0, incomplete };
    } catch (error) {
        return none(`the check failed (${String(error.message).split("\n")[0]}); dispatches without a journal record are not checked`);
    }
}

function unrecordedNote(check) {
    return check.unrecorded.map(item => `WARNING dispatch ${item.dispatch} (task ${item.task}, ${item.agent ?? "agent unknown"}` +
        `/${item.model ?? "model unknown"}, started ${item.started_at ?? "unknown"}) has no journal record: started without record-run.mjs, ` +
        `or its start failed or could not be verified`);
}

const selfScript = fileURLToPath(import.meta.url).split(path.sep).join("/");
const quotedPath = (file) => `'${String(file).replaceAll("'", "''")}'`;
const addRunScript = fileURLToPath(new URL("../../registry/add-run.mjs", import.meta.url)).split(path.sep).join("/");
// Single quotes: bash and PowerShell then leave $ alone; an embedded single quote is doubled (PowerShell).
export const quoted = (file) => `'${path.resolve(file).split(path.sep).join("/").replaceAll("'", "''")}'`;

// Settles the run's latest dispatch under the journal lock: the draft is written first (atomically, keeping
// anything the lead already filled in), then the marker in run.json, so an interrupted settlement is retried.
export function finishRun({ root, taskId, runId, orca, env = process.env, selector = null }) {
    if (!root || !taskId || !runId) throw new Error(usage);
    const folder = journalFolder(root, taskId, journalProfile(env));
    const dir = path.join(folder, runId);
    const draftFile = path.join(dir, "run-record.draft.json");
    const folderRelative = path.relative(root, dir).split(path.sep).join("/");
    let draft;
    let settled = false;
    const record = updateRun(folder, runId, (run) => {
        if (run.env !== "orca" || !run.orca?.run) throw new Error(`Run ${runId} was not started through record-run for Orca`);
        const last = latestDispatch(run);
        const existing = (() => { try { return JSON.parse(readFileSync(draftFile, "utf8")); } catch { return null; } })();
        // Already settled for this dispatch (checked under the lock): never overwrite what the lead filled in.
        if (run.orca.outcome_dispatch === last) {
            draft = existing ?? draftRecord(run, { root, folderRelative });
            if (!existing) writeAtomic(draftFile, draft);
            return null;
        }
        const route = selector ?? routeOf(run);
        if (!route) {
            const error = new Error(`Run ${runId} was started with a pairing code; pass it: finish … -- --pairing-code <code>`);
            error.code = "needs_selector";
            throw error;
        }
        const done = completionOf(run, last, route, orca);
        if (!done) {
            const error = new Error(`Dispatch ${last} has not finished yet (no worker_done, Orca reports it running); nothing was recorded`);
            error.code = "not_finished";
            throw error;
        }
        const base = run.orca.outcome_dispatch ? archiveCompletion(run) : run;
        const { runtime } = done;
        const updated = {
            ...base,
            outcome: done.outcome,
            finished_at: done.at,
            ...(done.reportPath ? { report_path: done.reportPath } : {}),
            ...(done.filesModified ? { files_modified: done.filesModified } : {}),
            ...(runtime?.model ? { confirmed: { model: runtime.model, ...(runtime.effort ? { effort: runtime.effort } : {}), source: "orca" } } : {}),
            orca: { ...base.orca, outcome_dispatch: last, completion_source: done.source },
        };
        const fresh = draftRecord(updated, { root, folderRelative });
        draft = { ...fresh };
        for (const [key, value] of Object.entries(existing ?? {})) if (value !== null && value !== undefined && key !== "_fill") draft[key] = value;
        writeAtomic(draftFile, draft);
        settled = true;
        return updated;
    });
    const todo = Object.entries(draft).filter(([, value]) => value === null).map(([key]) => key);
    const command = `node ${quoted(addRunScript)} --run-json ${quoted(path.join(dir, "run.json"))} --accept ${quoted(draftFile)}`;
    return { record: record ?? JSON.parse(readFileSync(path.join(dir, "run.json"), "utf8")), draft, todo, command, settled };
}

function runOrca(args, { timeout } = {}) {
    const executable = process.env.ORCA_CLI_COMMAND || "orca";
    try {
        return JSON.parse(execFileSync(executable, args, { encoding: "utf8", ...(timeout ? { timeout } : {}) }));
    } catch (error) {
        // worker-start exits 1 for failed or outcome_unknown starts, with the JSON receipt on stdout.
        try { return JSON.parse(error.stdout); } catch { throw error; }
    }
}

function main(argv) {
    const separator = argv.indexOf("--");
    if (separator < 0 && (argv[0] === "finish" || argv[0] === "sweep")) argv = [...argv, "--"];
    if (argv.indexOf("--") < 0) throw new Error(usage);
    return dispatch(argv, argv.indexOf("--"));
}

function dispatch(argv, separator) {
    const [head, tail] = [argv.slice(0, separator), argv.slice(separator + 1)];
    if (head[0] === "follow-up") {
        const [, root, taskId, runId, ...extra] = head;
        if (extra.length) throw new Error(usage);
        return followUp({ root, taskId, runId, sendArgs: tail, orca: runOrca });
    }
    if (head[0] === "sweep") {
        if (head.length !== 2) throw new Error(usage);
        const runs = [];
        let environment = null;
        let since = null;
        for (let i = 0; i < tail.length; i += 2) {
            if (!["--run", "--environment", "--since"].includes(tail[i]) || !tail[i + 1] || tail[i + 1].startsWith("--")) throw new Error(usage);
            if (tail[i] === "--run") runs.push(tail[i + 1]);
            else if (tail[i] === "--environment") environment = tail[i + 1];
            else since = tail[i + 1];
        }
        const found = sweep({ root: head[1], orca: runOrca });
        return { sweep: { ...found, unrecorded_dispatches: unrecordedDispatches({ root: head[1], orca: runOrca, runs, environment, since }) } };
    }
    if (head[0] === "finish") {
        const [, root, taskId, runId, ...extra] = head;
        if (extra.length) throw new Error(usage);
        return finishRun({ root, taskId, runId, selector: tail.length ? tail : null, orca: runOrca });
    }
    let role = "executor";
    let taskClass = null;
    let tier = null;
    let reason = null;
    let ab = null;
    let account = null;
    let quotaOverride = null;
    let mcp = "per-client";
    let mcpServers = null;
    let plan = true;
    while (head[0]?.startsWith("--")) {
        const flag = head.shift();
        if (flag === "--role") role = head.shift();
        else if (flag === "--mcp") mcp = head.shift();
        else if (flag === "--mcp-servers") mcpServers = parseServers(head.shift());
        else if (flag === "--class") taskClass = head.shift();
        else if (flag === "--tier") tier = head.shift();
        else if (flag === "--reason") reason = head.shift();
        else if (flag === "--ab") ab = head.shift();
        else if (flag === "--account") {
            if (account !== null) throw new Error("Pass --account once; nothing was started");
            account = head.shift() ?? "";
        }
        else if (flag === "--quota-override") quotaOverride = head.shift() ?? "";
        else if (flag === "--no-plan") plan = false;
        else throw new Error(usage);
    }
    const [root, taskId, machine, agent, model, ...extra] = head;
    if (extra.length) throw new Error(usage);
    return startRun({ root, taskId, machine, agent, model, role, mcp, mcpServers, plan, taskClass, tier, reason, ab, account, quotaOverride, quota: readQuota, startArgs: tail, orca: runOrca });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        const out = main(process.argv.slice(2));
        if (out.sweep) {
            console.log(JSON.stringify(out.sweep));
            for (const note of out.sweep.skipped) console.error("skipped " + note);
            for (const note of unrecordedNote(out.sweep.unrecorded_dispatches)) console.error(note);
            const check = out.sweep.unrecorded_dispatches;
            if (check.skipped) console.error("journal-record check skipped: " + check.skipped);
            else if (!check.complete) for (const reason of check.incomplete) console.error("journal-record check incomplete: " + reason);
            if (out.sweep.settled.length) console.error("Each settled run has a run-record.draft.json: fill its null fields and confirm with add-run.mjs (see `finish`).");
        } else if (out.command) {
            console.log(JSON.stringify({ run_id: out.record.run_id, outcome: out.record.outcome, finished_at: out.record.finished_at,
                draft: out.draft, lead_must_fill: out.todo }));
            console.error("Fill the null fields of the draft, then confirm with:\n  " + out.command);
        } else {
            console.log(JSON.stringify({ run_id: out.record?.run_id ?? null, receipt: out.receipt }));
        }
    } catch (error) {
        if (error.receipt) console.log(JSON.stringify({ run_id: null, receipt: error.receipt }));
        console.error(error.message);
        process.exitCode = 1;
    }
}
