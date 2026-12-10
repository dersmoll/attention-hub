// What doctor checks for Herdr. Configuration: mod configurations and shared.json hold project and script
// paths that go stale when a project folder moves. State: the window's recent folders and the terminals
// herdr-core keeps; Herdr rewrites these itself, so a stale path there is only a warning or a note.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const CONFIG_FIX = 'edit the path in the file (machine-local, only with the owner\'s approval), then restart the mod or Herdr: mods read their config only at start';

function appHome({ home, env }) {
  return env.HERDR_APP_HOME || path.join(home, '.config', 'herdr-app');
}

function terminalsFile({ home, env }) {
  return path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'herdr-core', 'default', 'terminals.json');
}

function terminalList(json) {
  return Object.values(json?.terminals ?? {}).filter(Boolean);
}

// A finished terminal cannot be un-kept, only removed; a live one is ended or no longer recovered.
export function terminalFix(terminal) {
  const address = terminal.address ?? '<t>';
  if (terminal.state !== 'live') return `remove it with hc rm ${address}`;
  return terminal.keep
    ? `end it with hc kill ${address}, or stop recovering it with hc keep ${address} --off`
    : `end it with hc kill ${address}`;
}

function terminalNote(terminal) {
  const where = terminal.labels?.where;
  return `terminal ${terminal.address ?? '?'}, ${terminal.state}${terminal.keep ? ', kept' : ''}${where ? `, ${where}` : ''}`;
}

export function configFiles({ home, env = process.env }) {
  const root = appHome({ home, env });
  const files = [{ path: path.join(root, 'shared.json'), kind: 'config', fix: CONFIG_FIX }];
  const mods = path.join(root, 'mods');
  if (existsSync(mods)) {
    for (const mod of readdirSync(mods)) files.push({ path: path.join(mods, mod, 'config.json'), kind: 'config', fix: CONFIG_FIX });
  }
  files.push({
    path: path.join(root, 'view.json'),
    kind: 'state',
    // Only the "recent" list of closed spaces holds folders, for every machine together; Herdr has no
    // command to drop an entry, and the running window rewrites the file, so this is a note, not a warning.
    level: 'info',
    paths: (json) => (Array.isArray(json.recent) ? json.recent.map((item) => item?.folder).filter(Boolean) : []),
    fix: 'a recent entry of a closed space, harmless; recent folders of other machines are expected here. To drop it now (machine-local, only with the owner\'s approval): quit Herdr, remove the entry from "recent" in the file, start Herdr',
  });
  files.push({
    path: terminalsFile({ home, env }),
    kind: 'state',
    // Finished terminals that are not kept are history; live or kept ones start in their folder again.
    paths: (json) => terminalList(json)
      .filter((terminal) => terminal.state === 'live' || terminal.keep)
      .map((terminal) => ({ path: terminal.last_cwd || terminal.cwd, note: terminalNote(terminal), fix: terminalFix(terminal) }))
      .filter((item) => item.path),
  });
  return files;
}

// Space and tab IDs (sp…, tb…, optionally machine/…) that configuration files point to.
const LIVE_ID = /^(?:[\w-]+\/)?(?:sp|tb)[0-9a-f]{32}$/u;

function collectIds(value, found) {
  if (typeof value === 'string') {
    if (LIVE_ID.test(value)) found.add(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectIds(item, found);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectIds(item, found);
  }
  return found;
}

function liveIds(listing) {
  const ids = new Set();
  for (const space of listing?.spaces ?? []) {
    if (space?.id) ids.add(space.id);
    for (const tab of space?.tabs ?? []) if (tab?.id) ids.add(tab.id);
  }
  return ids;
}

function runLs() {
  const run = spawnSync('herdr-app', ['ls'], { encoding: 'utf8', timeout: 15000 });
  if (run.error) return { skipped: `herdr-app ls: ${run.error.message}` };
  if (run.status !== 0) return { skipped: `herdr-app ls exit ${run.status}${run.stderr ? `: ${run.stderr.trim().split('\n')[0]}` : ''}` };
  try {
    return { listing: JSON.parse(run.stdout) };
  } catch {
    return { skipped: 'herdr-app ls did not return JSON' };
  }
}

function readTerminals(file) {
  try {
    return terminalList(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return [];
  }
}

// The last place ("space / tab") a local terminal recorded for a space or tab ID; newer terminals win.
function lastPlaces(terminals) {
  const places = new Map();
  const newestLast = [...terminals].sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0));
  for (const terminal of newestLast) {
    const where = terminal.labels?.where;
    for (const id of [terminal.labels?.['herdr.space'], terminal.labels?.['herdr.tab']]) {
      if (id && where) places.set(id, where);
    }
  }
  return places;
}

// Optional (doctor --live): spaces and tabs named in configuration exist in the running window, and kept
// terminals do not belong to a space that was closed on this machine.
export function liveCheck({ configs, home, env = process.env, ls = runLs, terminals = readTerminals(terminalsFile({ home, env })) }) {
  const { listing, skipped } = ls();
  if (!listing) return [{ level: 'info', message: `live check skipped: Herdr window is not running or not reachable (${skipped})` }];
  const ids = liveIds(listing);
  const places = lastPlaces(terminals);
  const results = [];
  for (const { file, json } of configs) {
    const closed = [];
    const remote = [];
    for (const id of collectIds(json, new Set())) {
      if (ids.has(id)) continue;
      if (id.includes('/')) {
        remote.push(id);
      } else {
        const place = places.get(id);
        closed.push(`${id}${place ? ` (last seen as ${place})` : ''}`);
      }
    }
    if (closed.length) {
      results.push({
        level: 'warn',
        message: `space and tab IDs closed on this machine, named in ${file}: ${closed.join(', ')}`,
        fix: 'pick the space or tab again in the mod settings, or remove the entry (only with the owner\'s approval), then reload Herdr',
      });
    }
    if (remote.length) {
      results.push({
        level: 'warn',
        message: `space and tab IDs of other machines not in the running window, named in ${file}: ${remote.join(', ')}`,
        fix: 'the machine may be offline; if it is online, the space was closed there: pick the space or tab again in the mod settings, or remove the entry',
      });
    }
  }
  for (const terminal of terminals) {
    const space = terminal.labels?.['herdr.space'];
    if (terminal.state === 'live' || !terminal.keep || !space || ids.has(space)) continue;
    // A missing folder is already reported from terminals.json.
    const folder = terminal.last_cwd || terminal.cwd;
    if (folder && !existsSync(folder)) continue;
    results.push({
      level: 'warn',
      message: `kept finished terminal from a closed space: ${terminalNote(terminal)}`,
      fix: terminalFix(terminal),
    });
  }
  if (results.length === 0) results.push({ level: 'ok', message: `live: spaces and tabs named in Herdr configuration exist (${ids.size} in the window), no kept terminals of closed spaces` });
  return results;
}
