import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { ROLE_STATES, checkPlanTask, journalFolder, journalProfile, registerRun, updateRun } from "../plan/write-journal.mjs";

// Orca adapter: Orca starts and tracks the worker (worker-start, send); this script only adds the run.json
// Orca does not write (core/PLAN_FORMAT.md, "Run journal"). It runs each Orca command once and never retries.
const usage = "Usage from Orca:\n" +
    "  record-run.mjs [--role executor|reviewer|consult] [--mcp none|per-client|explicit] [--no-plan] " +
    "<plan-root> <task-id> <machine> <agent> <model-or-unknown> -- <orca orchestration worker-start args>\n" +
    "  record-run.mjs follow-up <plan-root> <task-id> <run-id> -- <orca orchestration send args>";

// The options the script reads or adds must appear at most once and as "--name value", so what it checks
// is what Orca receives; anything else is refused before Orca is called.
const READ_OPTIONS = ["--to", "--task", "--task-title", "--model", "--effort", "--environment", "--on", "--pairing-code", "--json"];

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

export function startRun({ root, taskId, machine, agent, model, role = "executor", mcp = "per-client", plan = true,
    startArgs, orca, env = process.env, now = Date.now }) {
    if (!ROLE_STATES[role] || !["none", "per-client", "explicit"].includes(mcp) || !root || !taskId || !machine ||
        !agent || !model || !startArgs?.length) throw new Error(usage);
    const parent = orcaParent(env);
    const profileId = journalProfile(env);
    if (plan) checkPlanTask(root, taskId, role, machine, env);
    checkOptions(startArgs);
    const title = option(startArgs, "--task-title") ?? `${taskId} ${role}`;
    const args = ["orchestration", "worker-start", ...startArgs];
    // A new Task gets the task ID in its title; --task reuses an existing one.
    if (!startArgs.includes("--task-title") && !startArgs.includes("--task")) args.push("--task-title", title);
    const route = routing(startArgs);
    args.push(...route.add);
    if (!startArgs.includes("--json")) args.push("--json");
    const folder = journalFolder(root, taskId, profileId);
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
            const effort = start.effort ?? option(startArgs, "--effort");
            const requested = start.model ?? option(startArgs, "--model") ?? (model === "unknown" ? null : model);
            return {
                task_id: taskId, run_id: id, env: "orca", machine_alias: machine, agent: start.agent ?? agent, model: null,
                ...(profileId ? { profile_id: profileId } : {}),
                requested_model: requested,
                ...(effort ? { requested_effort: effort } : {}),
                role, mcp,
                terminal: "dispatch:" + start.dispatchId,
                parent, label: title, created_ms: started,
                cwd: String(shown.workspace ?? start.workspace ?? "").split("::").pop() || null,
                started_at: new Date(started).toISOString(),
                orca: {
                    version: env.ORCA_APP_VERSION, run: start.runId, task: start.taskId, dispatch: start.dispatchId,
                    mode: start.mode ?? null, session: start.terminal ?? null, follow_ups: [],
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
            return { ...run, orca: { ...run.orca, follow_ups: [...(run.orca.follow_ups ?? []),
                { dispatch: sent.dispatchId, task: sent.taskId ?? null, of: sent.followUpOf, at: new Date(now()).toISOString() }] } };
        });
        return { record, receipt };
    } catch (error) {
        throw keepReceipt(error, receipt);
    }
}

function runOrca(args) {
    const executable = process.env.ORCA_CLI_COMMAND || "orca";
    try {
        return JSON.parse(execFileSync(executable, args, { encoding: "utf8" }));
    } catch (error) {
        // worker-start exits 1 for failed or outcome_unknown starts, with the JSON receipt on stdout.
        try { return JSON.parse(error.stdout); } catch { throw error; }
    }
}

function main(argv) {
    const separator = argv.indexOf("--");
    if (separator < 0) throw new Error(usage);
    const [head, tail] = [argv.slice(0, separator), argv.slice(separator + 1)];
    if (head[0] === "follow-up") {
        const [, root, taskId, runId, ...extra] = head;
        if (extra.length) throw new Error(usage);
        return followUp({ root, taskId, runId, sendArgs: tail, orca: runOrca });
    }
    let role = "executor";
    let mcp = "per-client";
    let plan = true;
    while (head[0]?.startsWith("--")) {
        const flag = head.shift();
        if (flag === "--role") role = head.shift();
        else if (flag === "--mcp") mcp = head.shift();
        else if (flag === "--no-plan") plan = false;
        else throw new Error(usage);
    }
    const [root, taskId, machine, agent, model, ...extra] = head;
    if (extra.length) throw new Error(usage);
    return startRun({ root, taskId, machine, agent, model, role, mcp, plan, startArgs: tail, orca: runOrca });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        const { record, receipt } = main(process.argv.slice(2));
        console.log(JSON.stringify({ run_id: record?.run_id ?? null, receipt }));
    } catch (error) {
        if (error.receipt) console.log(JSON.stringify({ run_id: null, receipt: error.receipt }));
        console.error(error.message);
        process.exitCode = 1;
    }
}
