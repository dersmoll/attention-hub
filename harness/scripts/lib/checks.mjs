import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { runGit } from './git.mjs';

// Patterns for added lines that must not reach the shared harness: machine paths and secrets.
export const MACHINE_PATH_PATTERNS = [
  /\b[A-Za-z]:[\\/](?:Users|Work|home)[\\/]/,
  /\b[A-Za-z]:(?![\\/])\S*[\\/]/,
  /(?:^|[\s"'`(=])\/(?:Users|home)\/[^/\s]+\//,
  /(?:^|[\s"'`(=])\/(?:mnt\/)?[a-z](?:\/|$)/i,
  /(?:^|[\s"'`(=])\\\\[^\s\\]+\\[^\s\\]+/,
];
export const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:ghp|gho|github_pat|sk|xox[bp])[-_][A-Za-z0-9_-]{12,}/,
  /\b(?:api[_-]?key|secret|token|password)\b\s*[:=]\s*["']?[A-Za-z0-9+/_-]{12,}/i,
];
const FINDINGS = [
  ...MACHINE_PATH_PATTERNS.map((pattern) => ['machine path', pattern]),
  ['private key', SECRET_PATTERNS[0]],
  ['token', SECRET_PATTERNS[1]],
  ['secret assignment', SECRET_PATTERNS[2]],
];

export async function scanAddedLines(sourceRoot, base) {
  const diff = await runGit(['diff', '--unified=0', `${base}..HEAD`], sourceRoot);
  const findings = [];
  let file = null;
  for (const line of diff.stdout.split('\n')) {
    if (line.startsWith('+++ ')) file = line.replace(/^\+\+\+ (?:b\/)?/, '');
    else if (line.startsWith('+') && file) {
      for (const [kind, pattern] of FINDINGS) {
        if (pattern.test(line)) findings.push({ file, kind, line: line.slice(1).trim().slice(0, 120) });
      }
    }
  }
  return findings;
}

function hasTests(dir) {
  try {
    return readdirSync(dir, { recursive: true }).some((file) => String(file).endsWith('.test.mjs'));
  } catch {
    return false;
  }
}

// Runs the harness tests on the export branch. Tests that call export themselves do not recurse.
export function runHarnessTests(sourceRoot) {
  if (process.env.HARNESS_EXPORT_RUNNING || !hasTests(path.join(sourceRoot, 'scripts'))) {
    return { skipped: true, ok: true, output: '' };
  }
  const result = spawnSync(process.execPath, ['--test', 'scripts/*.test.mjs', 'scripts/plan/*.test.mjs', 'registry/*.test.mjs'], {
    cwd: sourceRoot, encoding: 'utf8', env: { ...process.env, HARNESS_EXPORT_RUNNING: '1' },
  });
  return { skipped: false, ok: result.status === 0, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}
