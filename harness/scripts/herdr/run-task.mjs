import { execFileSync } from "node:child_process";
import path from "node:path";
import { ROLE_STATES, checkPlanTask, journalFolder, journalProfile, registerRun } from "../plan/write-journal.mjs";

// Herdr adapter: starts a child session for a plan task and records run.json (core/PLAN_FORMAT.md, "Run journal").
const usage = "Usage from Herdr: run-task.mjs [--role executor|reviewer|consult] [--quiet] " +
    "<plan-root> <task-id> <machine> <cwd> <agent> <model-or-unknown> -- <program> [args]";

const argv = process.argv.slice(2);
let role = "executor";
let quiet = false;
while (argv[0]?.startsWith("--") && argv[0] !== "--") {
    const flag = argv.shift();
    if (flag === "--role") role = argv.shift();
    else if (flag === "--quiet") quiet = true;
    else throw new Error(usage);
}
const [root, taskId, machine, cwd, agent, model, separator, ...command] = argv;
const parent = process.env.HC_TERMINAL_ID;
if (!ROLE_STATES[role] || !root || !taskId || !machine || !cwd || !agent || !model ||
    separator !== "--" || !command.length || !parent) {
    throw new Error(usage);
}
const profileId = journalProfile();
checkPlanTask(root, taskId, role, machine);

const [program, ...programArgs] = command;
const client = path.basename(program, path.extname(program)).toLowerCase();
// Claude's built-in tool list and MCP configuration are independent.
const clientArgs = client === "claude" ? ["--strict-mcp-config", ...programArgs] : programArgs;

function core(args) {
    return JSON.parse(execFileSync("hc", args, { encoding: "utf8" }));
}
const label = (id) => "task-" + id.slice(0, 12);
const record = registerRun(journalFolder(root, taskId, profileId), (id) => {
    const launch = core(["run", "--bg", ...(quiet ? ["--no-notify"] : []), "--parent", parent, "--cwd", cwd,
        "--name", label(id), "--label", "task=" + taskId, "--label", "run=" + id, "--", program, ...clientArgs]);
    const live = core(["get", launch.address]);
    if (live.parent !== parent || live.name !== label(id) || !Number.isSafeInteger(live.created_ms) ||
        live.labels?.task !== taskId || live.labels?.run !== id) {
        throw new Error("Could not verify newly launched terminal " + launch.address);
    }
    return {
        task_id: taskId, run_id: id, env: "herdr", machine_alias: machine, agent, model: null,
        ...(profileId ? { profile_id: profileId } : {}),
        requested_model: model === "unknown" ? null : model, role,
        mcp: client !== "claude" ? "per-client" : programArgs.includes("--mcp-config") ? "explicit" : "none",
        terminal: live.address,
        parent, label: label(id), created_ms: live.created_ms, cwd: live.cwd,
        started_at: new Date(live.created_ms).toISOString(),
    };
});
console.log(JSON.stringify({ id: record.run_id, terminal: record.terminal, parent, started_ms: record.created_ms }));
