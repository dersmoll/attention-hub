#!/usr/bin/env node
// Checks what install-check cannot see: the machine around the project. The harness copy, the source
// clone, its access to origin and the project list in ~/.agent-harness, pending lessons and run records,
// and absolute paths in local configuration and state files of the environment adapters (they go stale
// when a folder moves). With --live the adapters also compare their configuration with the running
// environment.
// Usage: node <harness>/scripts/doctor.mjs [<project-root>] [--live] [--offline] [--config <file>...] [--home <dir>]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

function parseArgs(argv) {
  const result = { projectRoot: null, configs: [], home: os.homedir(), live: false, offline: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--config' && argv[index + 1]) result.configs.push(argv[++index]);
    else if (arg === '--home' && argv[index + 1]) result.home = argv[++index];
    else if (arg === '--live') result.live = true;
    else if (arg === '--offline') result.offline = true;
    else if (!arg.startsWith('--') && !result.projectRoot) result.projectRoot = arg;
    else throw new Error('Usage: node scripts/doctor.mjs [<project-root>] [--live] [--offline] [--config <file>...] [--home <dir>]');
  }
  result.projectRoot ??= '.';
  return result;
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/u, ''));
  } catch {
    return null;
  }
}

function git(cwd, args) {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return run.status === 0 ? run.stdout.trim() : null;
}

// Without a prompt: a missing credential or SSH passphrase fails fast instead of waiting for input.
export function checkOrigin(source, run = spawnSync) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
  env.GIT_SSH_COMMAND ??= 'ssh -o BatchMode=yes -o ConnectTimeout=10';
  const result = run('git', ['ls-remote', '--exit-code', 'origin', 'HEAD'], { cwd: source, encoding: 'utf8', timeout: 20000, env });
  if (result.status === 0) return { level: 'ok', message: 'source clone can read origin' };
  const reason = result.error ? result.error.message : String(result.stderr ?? '').trim().split('\n')[0];
  return {
    level: 'warn',
    message: `source clone cannot read origin${reason ? `: ${reason}` : ''}`,
    fix: 'HTTPS with 401 or 403: run gh auth login, then gh auth setup-git; SSH: load the key into ssh-agent and accept the host key once; otherwise check the network and the remote (git -C <source> remote -v). --offline skips this check',
  };
}

// Absolute Windows or POSIX paths inside any string of a JSON value.
export function absolutePaths(value, found = new Set()) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^[A-Za-z]:[\\/]/u.test(trimmed) || (/^\/[^/\s]/u.test(trimmed) && !trimmed.startsWith('//'))) found.add(trimmed);
  } else if (Array.isArray(value)) {
    for (const item of value) absolutePaths(item, found);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) absolutePaths(item, found);
  }
  return found;
}

function countLocalRuns(harnessRoot) {
  const root = path.join(harnessRoot, 'runs.local');
  if (!existsSync(root)) return 0;
  let count = 0;
  for (const year of readdirSync(root)) {
    const dir = path.join(root, year);
    if (statSync(dir).isDirectory()) count += readdirSync(dir).filter((file) => file.endsWith('.json')).length;
  }
  return count;
}

function localLessonIds(harnessRoot) {
  const file = path.join(harnessRoot, 'LESSONS.local.md');
  if (!existsSync(file)) return [];
  return [...readFileSync(file, 'utf8').matchAll(/^###\s+([a-z0-9-]+-\d{8}-\d+)\s*$/gimu)].map((match) => match[1]);
}

// An adapter may export from scripts/<adapter>/doctor-configs.mjs:
// - configFiles({ home }): machine-local files to scan, each a path or { path, kind, level, fix, paths }.
//   kind 'config' (default): a missing path is an error. kind 'state': the environment rewrites the file
//   itself, so a missing path is a warning; level overrides either. paths(json) picks the paths to check,
//   as strings or { path, note, fix } for a finding with its own context; default: every absolute path.
// - liveCheck({ configs, home }): optional comparison with the running environment, for --live.
async function loadAdapters(harnessRoot, adapters) {
  const modules = [];
  for (const adapter of adapters) {
    const module = path.join(harnessRoot, 'scripts', adapter, 'doctor-configs.mjs');
    if (existsSync(module)) modules.push(await import(pathToFileURL(module).href));
  }
  return modules;
}

function normaliseTarget(target) {
  return typeof target === 'string' ? { path: target, kind: 'config' } : { kind: 'config', ...target };
}

export async function runDoctor({ projectRoot, configs = [], home = os.homedir(), live = false, offline = false, originCheck = checkOrigin }) {
  const results = [];
  const add = (level, message, fix) => results.push(fix ? { level, message, fix } : { level, message });
  const root = path.resolve(projectRoot);
  const harnessRoot = path.join(root, 'harness');
  const manifest = readJson(path.join(harnessRoot, 'harness.json'));
  if (!manifest) {
    add('error', `no harness/harness.json in ${root}: the harness is not installed`);
    return results;
  }
  add('ok', `harness ${manifest.version} (source ${String(manifest.source_sha).slice(0, 7)}), adapters: ${(manifest.adapters ?? []).join(', ') || 'none'}`);

  const check = spawnSync(process.execPath, [path.join(harnessRoot, 'scripts', 'install-check.mjs'), root], { encoding: 'utf8' });
  if (check.status === 0) add('ok', 'install-check: harness copy is clean');
  else add('warn', `install-check exit ${check.status}: run it for the file list`);

  // A local-only install (a work repository) must stay out of the project's history.
  const journal = typeof manifest.journal_dir === 'string' && manifest.journal_dir ? manifest.journal_dir.replace(/\/+$/u, '') : null;
  if (manifest.local_only !== true && git(root, ['rev-parse', '--is-inside-work-tree']) === 'true') {
    const trackedHarness = git(root, ['ls-files', '--', 'harness/harness.json']);
    const ignored = spawnSync('git', ['check-ignore', '-q', '--', 'harness/harness.json'], { cwd: root, encoding: 'utf8' }).status === 0;
    if (trackedHarness === '' && !ignored) add('warn', 'harness/ is neither tracked nor ignored by git: if this is a work repository, "local_only" may be missing from harness.json', 'rerun install with --local-only, or commit harness/ if the project shares it');
  }
  if (manifest.local_only === true) {
    const problems = [];
    const tracked = spawnSync('git', ['ls-files', '--', 'harness/', 'CLAUDE.local.md', ...(journal ? [`${journal}/`] : [])], { cwd: root, encoding: 'utf8' });
    if (tracked.status !== 0) problems.push('cannot run git ls-files in the project');
    else if (tracked.stdout.trim()) problems.push(`tracked in git: ${tracked.stdout.trim().split('\n').slice(0, 3).join(', ')}`);
    for (const probe of ['harness/harness.json', 'CLAUDE.local.md', ...(journal ? [`${journal}/probe/run.json`] : [])]) {
      const ignored = spawnSync('git', ['check-ignore', '-q', '--no-index', '--', probe], { cwd: root, encoding: 'utf8' });
      if (ignored.status !== 0) problems.push(`not ignored by git: ${probe}`);
    }
    if (problems.length === 0) add('ok', `local only: harness/, CLAUDE.local.md${journal ? ` and ${journal}/` : ''} are untracked and excluded from git`);
    else add('error', `local only, but the harness can reach the repository: ${problems.join('; ')}`, 'rerun install for this project (it restores info/exclude); untrack with git rm -r --cached -- harness CLAUDE.local.md');
  }

  const stateDir = path.join(home, '.agent-harness');
  const source = readJson(path.join(stateDir, 'source.json'))?.path;
  if (!source) {
    add('warn', `no ${path.join(stateDir, 'source.json')}: register the project with update-all --add (see core/HARNESS_UPDATE.md)`);
  } else if (!existsSync(path.join(source, 'VERSION'))) {
    add('error', `source.json points to ${source}, which is not a harness clone`);
  } else {
    const version = readFileSync(path.join(source, 'VERSION'), 'utf8').trim();
    const branch = git(source, ['branch', '--show-current']);
    const dirty = git(source, ['status', '--porcelain']);
    add(branch === 'main' && !dirty ? 'ok' : 'warn',
      `source clone ${source}: version ${version}, branch ${branch || 'detached'}${dirty ? ', not clean' : ''}`);
    if (version !== manifest.version) add('warn', `project has ${manifest.version}, source clone has ${version}: update when the owner asks or at the weekly review`);
    // A clone that moved leaves source.json on an old copy that still looks valid: it lacks the commit this project came from.
    if (manifest.source_sha && git(source, ['cat-file', '-e', `${manifest.source_sha}^{commit}`]) === null) {
      add('warn', `source clone ${source} does not have commit ${manifest.source_sha} this project was installed from: source.json may point at a stale clone`,
        'run update-all from the current harness clone (it rewrites source.json), or git -C <source> fetch if this clone is only behind');
    }
    if (!offline) results.push(originCheck(source));
  }

  const projects = readJson(path.join(stateDir, 'projects.json'));
  if (Array.isArray(projects)) {
    const registered = projects.some((project) => path.resolve(project.root ?? '').toLowerCase() === root.toLowerCase());
    add(registered ? 'ok' : 'warn', registered ? 'project is registered for update-all' : 'project is not registered for update-all on this machine');
    for (const project of projects) {
      if (project.root && !existsSync(project.root)) add('error', `registered project no longer exists: ${project.root} (update-all --remove it)`);
    }
  }

  const runs = countLocalRuns(harnessRoot);
  const lessons = localLessonIds(harnessRoot);
  if (runs > 0 || lessons.length > 0) add('info', `waiting for export: ${runs} run record(s), ${lessons.length} lesson entr${lessons.length === 1 ? 'y' : 'ies'} in LESSONS.local.md`);

  const modules = await loadAdapters(harnessRoot, manifest.adapters ?? []);
  const targets = [
    ...modules.flatMap((module) => (module.configFiles ? module.configFiles({ home }) : [])),
    ...configs,
  ].map(normaliseTarget);
  const parsed = [];
  for (const target of targets) {
    if (!existsSync(target.path)) continue;
    const json = readJson(target.path);
    if (!json) {
      add('warn', `cannot parse ${target.path}`);
      continue;
    }
    if (target.kind === 'config') parsed.push({ file: target.path, json });
    const candidates = target.paths
      ? target.paths(json).map((item) => (typeof item === 'string' ? { path: item.trim() } : { ...item, path: String(item.path).trim() }))
      : [...absolutePaths(json)].map((item) => ({ path: item }));
    const unique = [...new Map(candidates.map((item) => [`${item.path}\n${item.note ?? ''}`, item])).values()];
    const missing = unique.filter((item) => absolutePaths(item.path).size > 0 && !existsSync(item.path));
    if (missing.length === 0) {
      add('ok', `paths exist in ${target.path}`);
      continue;
    }
    const state = target.kind === 'state';
    const level = target.level ?? (state ? 'warn' : 'error');
    // A finding with its own fix shows it; otherwise the file's fix is shown once, after the last finding.
    missing.forEach((item, index) => add(level,
      `missing path in ${state ? 'state ' : ''}${target.path}: ${item.path}${item.note ? ` (${item.note})` : ''}`,
      item.fix ?? (index === missing.length - 1 ? target.fix : undefined)));
  }

  if (live) {
    const checks = modules.filter((module) => module.liveCheck);
    if (checks.length === 0) add('info', 'live check: no installed adapter offers one');
    for (const module of checks) {
      try {
        results.push(...(await module.liveCheck({ configs: parsed, home })));
      } catch (error) {
        add('warn', `live check failed: ${error.message}`);
      }
    }
  }
  return results;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const results = await runDoctor(args);
  for (const { level, message, fix } of results) {
    console.log(`${level.padEnd(5)} ${message}`);
    if (fix) console.log(`      fix: ${fix}`);
  }
  const errors = results.filter((item) => item.level === 'error').length;
  const warnings = results.filter((item) => item.level === 'warn').length;
  console.log(`\n${errors} error(s), ${warnings} warning(s)`);
  process.exitCode = errors > 0 ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`doctor: ${error.message}`);
    process.exitCode = 2;
  });
}
