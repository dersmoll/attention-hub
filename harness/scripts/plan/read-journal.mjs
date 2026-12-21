import { existsSync, readFileSync } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { collectRunRecords } from "./run-records.mjs";

// Returns [[file, text], ...] for the run records of one task; exported for project wrappers.
export async function readJournal(root, taskId, profileId, mode, journalArg) {
    // The installed harness decides; without a manifest the legacy logs/herdr layout (Home Data, removed Herdr adapter) is read.
    const manifest = root ? path.join(root, "harness", "harness.json") : null;
    const journalDir = journalArg ??
        (manifest && existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")).journal_dir ?? "logs/runs" : "logs/herdr");
    if (!root || !/^[A-Z][A-Z0-9]*-[0-9]+\.[0-9A-Za-z]+$/.test(taskId ?? "") ||
        !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(profileId ?? "") ||
        !["legacy", "profiles"].includes(mode)) {
        throw new Error("Invalid journal selection");
}

const checkout = await realpath(root);
const requested = path.resolve(checkout, journalDir);
const relativeDirectory = path.relative(checkout, requested);
if (path.isAbsolute(journalDir) || /^[A-Za-z]:/.test(journalDir) || journalDir.startsWith("\\") ||
    path.isAbsolute(relativeDirectory) || relativeDirectory === ".." || relativeDirectory.startsWith(".." + path.sep)) {
    throw new Error("Journal directory must be a relative path inside the checkout");
}
const normalizedJournalDir = relativeDirectory.split(path.sep).join("/") || ".";
try {
    const physicalDirectory = await realpath(requested);
    const relativePhysical = path.relative(checkout, physicalDirectory);
    if (path.isAbsolute(relativePhysical) || relativePhysical === ".." || relativePhysical.startsWith(".." + path.sep)) {
        throw new Error("Journal directory must be a relative path inside the checkout");
    }
} catch (error) {
    if (error.code !== "ENOENT") throw error;
}

const files = new Map();
async function read(file) {
    let physicalPath;
    try {
        physicalPath = await realpath(file);
    } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
    }
    const relative = path.relative(checkout, physicalPath);
    if (path.isAbsolute(relative) || relative === ".." || relative.startsWith(".." + path.sep)) {
        throw new Error("Journal file resolves outside the checkout");
    }
    const text = (await readFile(physicalPath, "utf8")).replace(/^\uFEFF/, "");
    files.set(file, text);
    return text;
}

await collectRunRecords({id:taskId}, root, read, {id:profileId, legacyJournal:mode === "legacy"}, normalizedJournalDir);
return [...files];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    console.log(JSON.stringify(await readJournal(...process.argv.slice(2))));
}
