// Orca adapter for harness/scripts/doctor.mjs (contract in adapters/README.md, "Doctor").
// Orca keeps repos and worktrees in SQLite, so their paths come from the running Orca (--live) through its
// own CLI; the one JSON file below is state Orca rewrites itself and has no command to prune.
import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import path from 'node:path';

export function orcaDataDir({ home, env = process.env }) {
  if (env.ORCA_USER_DATA_PATH) return env.ORCA_USER_DATA_PATH;
  if (process.platform === 'win32') return path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'orca');
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'orca');
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'orca');
}

// "<repo-id>::<path>" or "<repo-id>::<path>@@<pane>" → path.
function keyPath(key) {
  const rest = String(key).split('::').slice(1).join('::');
  return rest.split('@@')[0];
}

// Only state that binds something to a folder. Not scanned: orca-usage-worktree-history.json and
// codex-project-trust-created.json only grow with every worktree ever removed, so a missing path there is normal.
export function configFiles({ home, env = process.env }) {
  return [{
    path: path.join(orcaDataDir({ home, env }), 'codex-pane-accounts.json'), kind: 'state', level: 'info',
    fix: 'the Codex account choice of a closed pane; Orca rewrites the file itself and has no command to drop an entry',
    paths: (json) => Object.keys(json.panes ?? {}).map(keyPath),
  }];
}

// Pinned to this machine's Orca: the folders are checked on this disk, whatever ORCA_ENVIRONMENT selects.
// On Linux `orca` on PATH is usually the GNOME screen reader, so only ORCA_CLI_COMMAND is used there.
function runOrca(args, env = process.env) {
  const command = env.ORCA_CLI_COMMAND || (process.platform === 'linux' ? null : 'orca');
  if (!command) return { error: 'set ORCA_CLI_COMMAND to the Orca CLI (on Linux, orca on PATH may be the GNOME screen reader)' };
  const run = spawnSync(command, [...args, '--environment', 'local', '--json'], { encoding: 'utf8', timeout: 30000 });
  if (run.error) return { error: run.error.code === 'ENOENT' ? 'orca CLI not found' : run.error.message };
  try {
    return JSON.parse(run.stdout);
  } catch {
    return { error: String(run.stderr || run.stdout).trim().split('\n')[0] || `exit ${run.status}` };
  }
}

const quote = (value) => `"${value}"`;
const replyError = (reply) => reply?.error?.message ?? reply?.error ?? 'no reply';

// 'folder', 'missing', 'file' (something else holds the path), 'relative' (Orca lists absolute paths, so a
// relative one is not checked against the current folder) or the error code when the disk refuses to tell (EACCES, EPERM).
export function folderState(folder) {
  if (!path.isAbsolute(folder)) return 'relative';
  try {
    return statSync(folder).isDirectory() ? 'folder' : 'file';
  } catch (error) {
    return error.code === 'ENOENT' || error.code === 'ENOTDIR' ? 'missing' : error.code ?? 'unknown';
  }
}

const cannotCheck = (what, folder, name, state) => ({
  level: 'warn',
  message: `cannot check Orca ${what} folder (${state === 'relative' ? 'not an absolute path' : state}): ${folder} (${name})`,
  fix: state === 'relative' ? 'see orca repo list and orca worktree list with --environment local; Orca should list absolute paths' : 'check that this user may read the folder and its parents',
});

// Compares the projects and worktrees this machine's Orca lists with the folders on disk.
export function liveCheck({ orca = runOrca, stateOf = folderState } = {}) {
  const status = orca(['status']);
  const runtime = status?.result?.runtime;
  if (!status?.ok || !runtime?.reachable) {
    return [{ level: 'info', message: `live check skipped: Orca is not running or not reachable (${status?.error?.message ?? status?.error ?? runtime?.state ?? 'no runtime'})` }];
  }
  const repoReply = orca(['repo', 'list']);
  const worktreeReply = orca(['worktree', 'list', '--limit', '100000']);
  const failed = [['orca repo list', repoReply], ['orca worktree list', worktreeReply]].filter(([, reply]) => !reply?.ok);
  if (failed.length) {
    return [{
      level: 'warn',
      message: `live check: ${failed.map(([command, reply]) => `${command} failed (${replyError(reply)})`).join('; ')}, folders not checked`,
      fix: 'run the failed command with --environment local to see why',
    }];
  }
  const repos = repoReply.result?.repos;
  const worktreeList = worktreeReply.result;
  const worktrees = worktreeList?.worktrees;
  const malformed = (rows) => !Array.isArray(rows) || rows.some((row) => typeof row?.path !== 'string' || !row.path || !row.id);
  if (malformed(repos) || malformed(worktrees) || worktreeList.truncated) {
    return [{
      level: 'warn',
      message: `live check: Orca's project or worktree list is ${worktreeList?.truncated ? `truncated (${worktrees?.length} of ${worktreeList.totalCount})` : 'missing or malformed'}, folders not checked`,
      fix: 'run orca repo list and orca worktree list with --environment local to see why',
    }];
  }
  const results = [];
  // A hidden project is one the owner already set aside (orca repo hide): its folder may be gone.
  const active = repos.filter((repo) => !repo.hiddenAt);
  const hiddenIds = new Set(repos.filter((repo) => repo.hiddenAt).map((repo) => repo.id));
  const missingIds = new Set();
  for (const repo of active) {
    const name = repo.displayName ?? repo.id;
    const state = stateOf(repo.path);
    if (state === 'folder') continue;
    if (state !== 'missing' && state !== 'file') {
      results.push(cannotCheck('project', repo.path, name, state));
      continue;
    }
    missingIds.add(repo.id);
    results.push({
      level: 'error',
      message: state === 'file' ? `Orca project path is a file, not a folder: ${repo.path} (${name})` : `Orca project folder is missing: ${repo.path} (${name})`,
      fix: `if it moved, add the new folder with orca repo add --environment local --path <folder> --kind ${repo.kind ?? 'git'}, then set this entry aside with orca repo hide --environment local --repo ${quote('id:' + repo.id)}`,
    });
  }
  // Worktrees of hidden projects are not checked; those of a missing project are covered by its error.
  const checked = worktrees.filter((worktree) => (worktree.hostId ?? 'local') === 'local' && !hiddenIds.has(worktree.repoId));
  for (const worktree of checked) {
    if (worktree.isMainWorktree || missingIds.has(worktree.repoId)) continue;
    const name = worktree.displayName ?? worktree.branch ?? worktree.id;
    const state = stateOf(worktree.path);
    if (state === 'folder') continue;
    if (state !== 'missing' && state !== 'file') {
      results.push(cannotCheck('worktree', worktree.path, name, state));
      continue;
    }
    const forget = `orca worktree rm --environment local --worktree ${quote('id:' + worktree.id)}`;
    results.push(state === 'file' ? {
      level: 'warn',
      message: `Orca worktree path is a file, not a folder: ${worktree.path} (${name})`,
      fix: `look at the file and move it aside if it is needed, then forget the worktree with ${forget}, without --force`,
    } : {
      level: 'warn',
      message: `Orca worktree folder is missing: ${worktree.path} (${name})`,
      fix: `forget it with ${forget}; add --force only if Orca refuses and nothing in it is needed`,
    });
  }
  if (results.length === 0) {
    const hidden = hiddenIds.size;
    results.push({ level: 'ok', message: `live: Orca ${runtime.appVersion ?? '?'} lists ${active.length} project(s)${hidden ? ` (${hidden} hidden)` : ''} and ${checked.length} local worktree(s), all folders exist` });
  }
  return results;
}
