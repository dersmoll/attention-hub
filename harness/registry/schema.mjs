const ROLES = new Set(["executor", "reviewer", "lead", "consult"]);
const OUTCOMES = new Set(["accepted_first", "accepted_after_fix", "rejected", "timeout", "no_result", "aborted"]);
const COST_SOURCES = new Set(["client_metric", "tariff_estimate"]);
const SUBSCRIPTION_PERCENT_UNITS = new Set(["%", "percent", "pct"]);
import { readFileSync } from "node:fs";

const CATALOG_FILE = new URL("./catalog.json", import.meta.url);
const CATALOG_CLIENT = { claude: "claude-code" };
let catalogClients;
function catalogClientsOnce() {
  if (catalogClients === undefined) {
    try { catalogClients = JSON.parse(readFileSync(CATALOG_FILE, "utf8")).clients ?? {}; } catch { catalogClients = null; }
  }
  return catalogClients;
}

// The aliases a record of this client may carry: the catalog's accounts plus <client>-unknown (claude-code is "claude").
export function accountAliases(client, clients = catalogClientsOnce()) {
  const name = CATALOG_CLIENT[client] ?? client;
  const accounts = clients?.[name]?.accounts;
  const listed = accounts && typeof accounts === "object" && !Array.isArray(accounts) ? Object.keys(accounts) : [];
  return [...listed, `${name === "claude-code" ? "claude" : name}-unknown`];
}

// Free-text accounts of records written before the alias rule (a project's queued harness/runs.local) and the alias
// each maps to; the unattributable codex values and anything not listed become <client>-unknown.
const LEGACY_ACCOUNTS = {
  claude: { team: "claude-team", default: "claude-team", owner: "claude-team", "personal (Orca managed, Acer)": "claude-personal" },
  codex: { team: "codex-team", work: "codex-team", personal: "codex-plus", "codex-plus-main": "codex-plus" },
  devin: { pro: "devin-pro", default: "devin-pro", "owner-devin-pro": "devin-pro" },
  antigravity: { plus: "antigravity-plus", default: "antigravity-plus" },
};

// The alias for a record's account: unchanged when it is already allowed, null, or not a string.
export function migratedAccount(client, value) {
  if (typeof value !== "string" || !value || typeof client !== "string") return value;
  if (accountAliases(client).includes(value)) return value;
  const name = client === "claude-code" ? "claude" : client;
  const mapped = LEGACY_ACCOUNTS[name]?.[value];
  return mapped && accountAliases(client).includes(mapped) ? mapped : `${name}-unknown`;
}

function checkAccount(errors, value, client) {
  if (value === null) return;
  checkString(errors, value, "account");
  if (typeof value !== "string" || !value || typeof client !== "string") return;
  const allowed = accountAliases(client);
  if (!allowed.includes(value)) {
    errors.push(`account "${value}" is not an alias of ${client}; use one of: ${allowed.join(", ")}, or null`);
  }
}

const SCHEMA_VERSIONS = new Set([1, "0-draft"]);

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireField(errors, record, field) {
  if (!(field in record)) errors.push(`missing required field: ${field}`);
}

function checkString(errors, value, field, { allowNull = false } = {}) {
  if (allowNull && value === null) return;
  if (typeof value !== "string" || value.length === 0) errors.push(`${field} must be a non-empty string`);
}

function checkNonNegativeNumber(errors, value, field, { integer = false, allowNull = false } = {}) {
  if (allowNull && value === null) return;
  const valid = typeof value === "number" && Number.isFinite(value) && value >= 0 && (!integer || Number.isSafeInteger(value));
  if (!valid) errors.push(`${field} must be ${allowNull ? "null or " : ""}a non-negative ${integer ? "integer" : "finite number"}`);
}

function checkRequiredKeys(errors, object, keys, field) {
  for (const key of keys) {
    if (!(key in object)) errors.push(`${field}.${key} is required`);
  }
}

function checkConfiguration(errors, value, field, { confirmed = false } = {}) {
  if (confirmed && value === null) return;
  if (!isObject(value)) {
    errors.push(`${field} must be ${confirmed ? "null or " : ""}an object`);
    return;
  }
  checkString(errors, value.model, `${field}.model`);
  if (!confirmed || "effort" in value) checkString(errors, value.effort, `${field}.effort`);
  if (confirmed) checkString(errors, value.source, `${field}.source`);
}

function checkTokens(errors, value) {
  if (value === null) return;
  if (!isObject(value)) {
    errors.push("tokens must be null or an object");
    return;
  }
  const keys = ["input", "cache_read", "cache_create", "output"];
  checkRequiredKeys(errors, value, keys, "tokens");
  for (const key of keys) {
    if (key in value) checkNonNegativeNumber(errors, value[key], `tokens.${key}`, { integer: true });
  }
}

function checkCost(errors, value) {
  if (value === null) return;
  if (!isObject(value)) {
    errors.push("cost must be null or an object");
    return;
  }
  checkRequiredKeys(errors, value, ["value", "unit", "source"], "cost");
  if ("value" in value) checkNonNegativeNumber(errors, value.value, "cost.value", { allowNull: true });
  if ("unit" in value) {
    checkString(errors, value.unit, "cost.unit", { allowNull: true });
    if (typeof value.unit === "string" && SUBSCRIPTION_PERCENT_UNITS.has(value.unit.trim().toLowerCase())) {
      errors.push("cost.unit must not be a subscription percentage");
    }
  }
  if ("source" in value && value.source !== null && !COST_SOURCES.has(value.source)) {
    errors.push(`cost.source must be null or one of: ${[...COST_SOURCES].join(", ")}`);
  }
}

function checkQuota(errors, value) {
  if (value === null) return;
  if (!isObject(value)) {
    errors.push("quota must be null or an object");
    return;
  }
  checkRequiredKeys(errors, value, ["before", "after", "unit", "window"], "quota");
  for (const key of ["before", "after"]) {
    if (key in value) checkNonNegativeNumber(errors, value[key], `quota.${key}`, { allowNull: true });
  }
  for (const key of ["unit", "window"]) {
    if (key in value) checkString(errors, value[key], `quota.${key}`, { allowNull: true });
  }
}

function checkQuality(errors, record) {
  if (!isObject(record.quality)) {
    errors.push("quality must be an object");
    return;
  }
  const numericKeys = record.role === "reviewer" ? ["findings", "confirmed", "unique", "false"] :
    record.role === "executor" ? ["checks_passed", "checks_total"] : [];
  if (record.role === "reviewer" && record.task_ref?.startsWith("benchmark:")) numericKeys.push("expected_defects", "missed");
  for (const key of numericKeys) {
    if (!(key in record.quality)) errors.push(`quality.${key} is required for role ${record.role}`);
    else checkNonNegativeNumber(errors, record.quality[key], `quality.${key}`, { integer: true });
  }
}

// validateRun returns human-readable problems rather than throwing so CLI callers can print them all.
export function validateRun(record) {
  const errors = [];
  if (!isObject(record)) return ["run record must be an object"];

  const required = [
    "schema_version", "run_id", "date", "eval_id", "attempt", "task_class", "task_ref", "brief_version",
    "harness_version", "machine", "role", "env", "client", "client_version", "requested", "confirmed",
    "mcp", "outcome", "wall_time_s", "time_to_accept_s", "interventions", "tokens", "cost", "quality",
    "evidence", "calibration",
  ];
  for (const field of required) requireField(errors, record, field);
  if (errors.length) return errors;

  if (!SCHEMA_VERSIONS.has(record.schema_version)) errors.push('schema_version must be 1 or "0-draft"');
  const draft = record.schema_version === "0-draft";
  if (!draft) {
    for (const field of ["account", "quota"]) requireField(errors, record, field);
  }

  checkString(errors, record.run_id, "run_id");
  if (typeof record.run_id === "string" && !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(record.run_id)) {
    errors.push("run_id must start with a letter or digit and contain only letters, digits, dots, underscores and hyphens");
  }
  // Windows reserves these device basenames in every directory, with any extension, so a run record file
  // named after them cannot be written there at all.
  if (typeof record.run_id === "string" && /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i.test(record.run_id)) {
    errors.push("run_id must not be a Windows reserved device name (CON, PRN, AUX, NUL, COM1-9, LPT1-9)");
  }
  if (typeof record.date !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(record.date) ||
      Number.isNaN(Date.parse(record.date))) {
    errors.push("date must be a UTC ISO-8601 timestamp ending in Z");
  }
  checkString(errors, record.eval_id, "eval_id");
  if (!Number.isSafeInteger(record.attempt) || record.attempt < 1) errors.push("attempt must be a positive integer");
  checkString(errors, record.task_class, "task_class");
  if (typeof record.task_ref !== "string" ||
      !(/^(?:benchmark:[^\s/@]+@[1-9][0-9]*|project:[^\s/]+\/[^\s/]+)$/.test(record.task_ref))) {
    errors.push("task_ref must be benchmark:<id>@<integer version> or project:<project>/<task-id>");
  }
  checkString(errors, record.brief_version, "brief_version");
  checkString(errors, record.harness_version, "harness_version", { allowNull: draft });
  checkString(errors, record.machine, "machine");
  if (!ROLES.has(record.role)) errors.push(`role must be one of: ${[...ROLES].join(", ")}`);
  checkString(errors, record.env, "env");
  checkString(errors, record.client, "client");
  checkString(errors, record.client_version, "client_version");
  if ("account" in record) checkAccount(errors, record.account, record.client);

  checkConfiguration(errors, record.requested, "requested");
  checkConfiguration(errors, record.confirmed, "confirmed", { confirmed: true });
  if ("quota" in record) checkQuota(errors, record.quota);

  if (record.mcp !== "none" && (!Array.isArray(record.mcp) || record.mcp.some(item => typeof item !== "string" || !item))) {
    errors.push('mcp must be "none" or an array of server names');
  }
  if (!OUTCOMES.has(record.outcome)) errors.push(`outcome must be one of: ${[...OUTCOMES].join(", ")}`);
  checkNonNegativeNumber(errors, record.wall_time_s, "wall_time_s");
  checkNonNegativeNumber(errors, record.time_to_accept_s, "time_to_accept_s", { allowNull: true });
  if (!Array.isArray(record.interventions)) {
    errors.push("interventions must be an array");
  } else {
    record.interventions.forEach((intervention, index) => {
      if (!isObject(intervention)) {
        errors.push(`interventions[${index}] must be an object`);
        return;
      }
      checkString(errors, intervention.by, `interventions[${index}].by`);
      checkString(errors, intervention.reason, `interventions[${index}].reason`);
    });
  }

  checkTokens(errors, record.tokens);
  checkCost(errors, record.cost);
  checkQuality(errors, record);
  if (!isObject(record.evidence)) {
    errors.push("evidence must be an object");
  } else {
    checkString(errors, record.evidence.machine, "evidence.machine");
    checkString(errors, record.evidence.path, "evidence.path");
  }
  if (typeof record.calibration !== "boolean") errors.push("calibration must be a boolean");
  // Optional A/B arm of a run on a real task (EXPERIMENTS.md, "Trying candidates on real tasks").
  if ("ab" in record && !["primary", "candidate"].includes(record.ab)) errors.push('ab must be "primary" or "candidate" when present');

  return errors;
}
