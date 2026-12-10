import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readPlan } from "./read-plan.mjs";

// Shared by the adapters' launch scripts: one writer of run.json (core/PLAN_FORMAT.md, "Run journal").

export const ROLE_STATES = { executor: ["active"], reviewer: ["active", "review"], consult: ["active", "review"] };

// PLAN_PROFILE_ID puts the journal under profiles/<id>/; the HERDR_ names are the legacy spelling.
export function journalProfile(env = process.env) {
    const profileId = env.PLAN_PROFILE_ID ?? env.HERDR_PLAN_PROFILE_ID;
    if (profileId && !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(profileId)) throw new Error("Invalid profile ID");
    return profileId || null;
}

// The task must be in the plan, in a state the role may start from, and assigned to this machine.
export function checkPlanTask(root, taskId, role, machine, env = process.env) {
    const planPath = env.PLAN_PATH ?? env.HERDR_PLAN_PATH;
    const task = readPlan(root, planPath).phases.flatMap(phase => phase.rows).find(row => row.id === taskId);
    if (!task || !ROLE_STATES[role].includes(task.state) || task.machine !== machine) {
        throw new Error(`The task must be ${ROLE_STATES[role].join(" or ")} and assigned to this machine`);
    }
    return task;
}

// The journal directory comes from the installed harness; Home Data keeps its historical logs/herdr.
// Task IDs name a folder: the same pattern read-journal accepts keeps them inside the journal.
export function journalFolder(root, taskId, profileId) {
    if (!/^[A-Z][A-Z0-9]*-[0-9]+\.[0-9A-Za-z]+$/.test(taskId ?? "")) throw new Error("Invalid task ID");
    const manifest = path.join(root, "harness", "harness.json");
    const journalDir = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")).journal_dir ?? "logs/runs" : "logs/herdr";
    if (path.isAbsolute(journalDir) || /^[A-Za-z]:|^[\\/]/.test(journalDir) || journalDir.split(/[\\/]/).includes("..")) {
        throw new Error("Invalid journal_dir");
    }
    return path.resolve(root, journalDir, ...(profileId ? ["profiles", profileId] : []), taskId);
}

export function writeAtomic(file, value) {
    const temp = file + "." + randomUUID() + ".tmp";
    writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
    renameSync(temp, file);
}

function readIndex(indexFile) {
    let attempts = [];
    try { attempts = JSON.parse(readFileSync(indexFile, "utf8")); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    if (!Array.isArray(attempts)) throw new Error("Invalid runs index");
    return attempts;
}

// Holds the task's register lock while launch(id) starts the session and returns its run.json record,
// then writes run.json before the runs.json index. Nothing is written if launch throws.
export function registerRun(folder, launch) {
    mkdirSync(folder, { recursive: true });
    const lock = path.join(folder, "register.lock");
    mkdirSync(lock);
    try {
        const indexFile = path.join(folder, "runs.json");
        const attempts = readIndex(indexFile);
        const id = randomUUID();
        const record = launch(id);
        mkdirSync(path.join(folder, id));
        writeAtomic(path.join(folder, id, "run.json"), record);
        writeAtomic(indexFile, [...attempts, id]);
        return record;
    } finally {
        rmdirSync(lock);
    }
}

// Rewrites one existing run.json under the task's lock (e.g. to add a follow-up session address).
// change(run) may act while the lock is held; returning null leaves the file as it was.
export function updateRun(folder, runId, change) {
    if (!/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(runId)) throw new Error("Invalid run ID");
    const file = path.join(folder, runId, "run.json");
    const lock = path.join(folder, "register.lock");
    mkdirSync(lock);
    try {
        const record = change(JSON.parse(readFileSync(file, "utf8")));
        if (record) writeAtomic(file, record);
        return record;
    } finally {
        rmdirSync(lock);
    }
}
