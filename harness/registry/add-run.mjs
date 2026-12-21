import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateRun } from "./schema.mjs";
import { MACHINE_PATH_PATTERNS, SECRET_PATTERNS } from "../scripts/lib/checks.mjs";

const usage = "Usage: node registry/add-run.mjs [--run-json <path-to-run.json>] --accept <acceptance.json> " +
  "[--out-dir <dir>] [--dry-run]";
const registryDir = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.dirname(registryDir);
// Inside a project the harness copy lives in <project>/harness with harness.json instead of VERSION.
const installedManifest = path.join(repositoryRoot, "harness.json");

export function defaultOutDir() {
  return existsSync(installedManifest) ? path.join(repositoryRoot, "runs.local") : path.join(registryDir, "runs");
}

function harnessVersion() {
  if (existsSync(installedManifest)) return JSON.parse(readFileSync(installedManifest, "utf8")).version;
  return readFileSync(path.join(repositoryRoot, "VERSION"), "utf8").trim();
}

function parseArgs(argv) {
  const options = { outDir: null, dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === "--dry-run") {
      options.dryRun = true;
    } else if (flag === "--run-json" || flag === "--accept" || flag === "--out-dir") {
      const value = argv[++index];
      if (!value) throw new Error(usage);
      if (flag === "--run-json") options.runJson = value;
      else if (flag === "--accept") options.accept = value;
      else options.outDir = value;
    } else {
      throw new Error(usage);
    }
  }
  if (!options.accept) throw new Error(usage);
  return options;
}

function readJson(file, label) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`Could not read ${label} ${file}: ${error.message}`);
  }
}

export function slugify(value) {
  const slug = String(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
  return slug || "run";
}

function listRunFiles(root) {
  if (!existsSync(root)) return [];
  const files = [];
  for (const year of readdirSync(root, { withFileTypes: true })) {
    if (!year.isDirectory() || !/^\d{4}$/.test(year.name)) continue;
    const directory = path.join(root, year.name);
    for (const file of readdirSync(directory)) {
      if (file.endsWith(".json")) files.push(path.join(directory, file));
    }
  }
  return files;
}

function existingRunRecords(outDir) {
  const records = [];
  for (const file of listRunFiles(outDir)) {
    try {
      records.push(JSON.parse(readFileSync(file, "utf8")));
    } catch {
      // Invalid existing records are reported by aggregate; they must not block numbering here.
    }
  }
  return records;
}

function existingAttempts(outDir, evalId) {
  let highest = 0;
  for (const record of existingRunRecords(outDir)) {
    if (record.eval_id === evalId && Number.isSafeInteger(record.attempt)) highest = Math.max(highest, record.attempt);
  }
  return highest;
}

function duplicateAttempt(outDir, evalId, attempt) {
  return existingRunRecords(outDir).find(record => record.eval_id === evalId && record.attempt === attempt) ?? null;
}

// Registry string values must never carry an absolute Windows drive path (D:\... or D:/...), whoever the
// drive belongs to. The word boundary keeps URLs like https:// out of scope. Shared harness content uses
// the narrower MACHINE_PATH_PATTERNS, but run records are user evidence and get the general rule.
const WINDOWS_DRIVE_PATH = /\b[A-Za-z]:[\\/]/;

function unsafeStrings(value, field = "record", found = []) {
  if (typeof value === "string") {
    if (WINDOWS_DRIVE_PATH.test(value) || MACHINE_PATH_PATTERNS.some(pattern => pattern.test(value))) {
      found.push(`${field} looks like a machine path`);
    }
    if (SECRET_PATTERNS.some(pattern => pattern.test(value))) found.push(`${field} looks like a secret`);
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => unsafeStrings(item, `${field}[${index}]`, found));
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) unsafeStrings(item, `${field}.${key}`, found);
  }
  return found;
}

export function validateEvidencePath(record) {
  const evidencePath = record.evidence?.path;
  if (typeof evidencePath !== "string") return [];
  const driveRelative = /^[A-Za-z]:(?![\\/])/.test(evidencePath);
  const uncOrUncLike = evidencePath.startsWith("\\\\") || evidencePath.startsWith("//");
  const posixWindowsMount = /^\/(?:mnt\/)?[a-z](?:\/|$)/i.test(evidencePath);
  if (path.posix.isAbsolute(evidencePath) || path.win32.isAbsolute(evidencePath) || driveRelative || uncOrUncLike ||
      posixWindowsMount || evidencePath.split(/[\\/]+/).includes("..")) {
    return ["evidence.path must be relative and must not contain .. or a machine-specific root"];
  }
  return [];
}

// Every check a stored record must pass; export uses it for records coming from projects.
export function checkRunRecord(record) {
  return [...new Set([...validateRun(record), ...validateEvidencePath(record), ...unsafeStrings(record)])];
}

function startDate(run) {
  const started = run.started_at ?? run.created_at ?? run.created;
  if (typeof started === "string" && !Number.isNaN(Date.parse(started))) return new Date(started).toISOString();
  if (Number.isSafeInteger(run.created_ms)) return new Date(run.created_ms).toISOString();
  return new Date().toISOString();
}

const RUN_COPY_FIELDS = [
  "eval_id", "attempt", "task_class", "task_ref", "brief_version", "machine", "role", "env", "client",
  "client_version", "requested", "confirmed", "account", "quota", "mcp", "outcome", "wall_time_s",
  "time_to_accept_s", "interventions", "tokens", "cost", "quality", "evidence", "calibration", "ab",
];

export function buildRunRecord(run, acceptance, { harnessVersion, outDir }) {
  const merged = {};
  for (const field of RUN_COPY_FIELDS) {
    if (field in run) merged[field] = run[field];
  }
  // The A/B arm chosen at start (run.json choice.ab) is kept even if the acceptance file omits it.
  if (run.choice?.ab && !("ab" in merged)) merged.ab = run.choice.ab;
  Object.assign(merged, acceptance);
  // Fill hints of a draft (field -> text) guide the lead and are never part of the record.
  delete merged._fill;
  if (run.run_id && !acceptance.journal_run_id) merged.journal_run_id = run.run_id;
  if (!acceptance.run_id) delete merged.run_id;
  merged.schema_version = 1;
  merged.harness_version = harnessVersion;
  merged.machine = acceptance.machine ?? run.machine ?? run.machine_alias;
  merged.date = acceptance.date ?? startDate(run);
  if (!merged.eval_id) {
    const requested = merged.requested ?? {};
    merged.eval_id = slugify([merged.task_ref, merged.client, requested.model, requested.effort].join("/"));
  }
  if (!merged.attempt) merged.attempt = existingAttempts(outDir, merged.eval_id) + 1;
  // Later attempts get a suffix so a same-day retry does not collide with attempt 1.
  if (!merged.run_id) {
    merged.run_id = `${merged.date.slice(0, 10)}-${slugify(merged.eval_id)}${merged.attempt > 1 ? `-a${merged.attempt}` : ""}`;
  }
  return merged;
}

export function runAdd(argv, { cwd = process.cwd(), stdout = console.log, stderr = console.error } = {}) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    stderr(error.message);
    return 2;
  }
  try {
    // Runs started outside run-task have no run.json; the acceptance file then carries everything.
    const run = options.runJson ? readJson(path.resolve(cwd, options.runJson), "run JSON") : {};
    const acceptance = readJson(path.resolve(cwd, options.accept), "acceptance JSON");
    const outDir = options.outDir ? path.resolve(cwd, options.outDir) : defaultOutDir();
    const record = buildRunRecord(run, acceptance, { harnessVersion: harnessVersion(), outDir });
    // A hinted field still null was not filled: refuse rather than record it.
    const unfilled = Object.entries(acceptance._fill ?? {}).filter(([field]) => record[field] === null || record[field] === undefined);
    if (unfilled.length) {
      for (const [field, hint] of unfilled) stderr(`error: ${field} is still null in the draft; fill it: ${hint}`);
      return 1;
    }
    const errors = checkRunRecord(record);
    if (errors.length) {
      for (const error of errors) stderr(`error: ${error}`);
      return 1;
    }
    const year = record.date.slice(0, 4);
    const yearDir = path.resolve(outDir, year);
    const target = path.resolve(yearDir, `${record.run_id}.json`);
    const relativeTarget = path.relative(yearDir, target);
    if (relativeTarget === ".." || relativeTarget.startsWith(`..${path.sep}`) || path.isAbsolute(relativeTarget)) {
      stderr(`error: resolved run record target escapes ${yearDir}`);
      return 1;
    }
    if (existsSync(target)) {
      stderr(`error: refusing to overwrite existing run record: ${target}`);
      return 1;
    }
    // run_id is immutable and unique across every year directory: a submission whose date selects another
    // year must not silently create a second copy of one attempt.
    const existing = existingRunRecords(outDir);
    const sameRunId = existing.find(item => item.run_id === record.run_id);
    if (sameRunId) {
      stderr(`error: duplicate run_id: ${record.run_id} is already recorded in ${sameRunId.date?.slice(0, 4) ?? "another year"}`);
      return 1;
    }
    const duplicate = duplicateAttempt(outDir, record.eval_id, record.attempt);
    if (duplicate && duplicate.run_id !== record.run_id) {
      stderr(`error: duplicate (eval_id, attempt): ${record.eval_id} attempt ${record.attempt} is already recorded as ${duplicate.run_id}`);
      return 1;
    }
    const content = JSON.stringify(record, null, 2).replace(/\r\n/g, "\n") + "\n";
    if (options.dryRun) {
      stdout(`dry run: would write ${target}`);
    } else {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, content, { encoding: "utf8", flag: "wx" });
      stdout(`wrote ${target}`);
    }
    return 0;
  } catch (error) {
    stderr(`error: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runAdd(process.argv.slice(2));
}
