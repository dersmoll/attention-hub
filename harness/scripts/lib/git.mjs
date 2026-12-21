import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export function runGit(args, cwd, options = {}) {
  const { allowFailure = false } = options;
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      const result = {
        code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
        stdout: stdout ?? '',
        stderr: stderr ?? '',
      };
      if (error && !allowFailure) {
        error.stdout = result.stdout;
        error.stderr = result.stderr;
        reject(error);
        return;
      }
      resolve(result);
    });
  });
}

export async function gitTrimmed(args, cwd) {
  const result = await runGit(args, cwd);
  return result.stdout.trim();
}

export async function isGitWorktree(root) {
  const result = await runGit(['-C', root, 'rev-parse', '--is-inside-work-tree'], root, { allowFailure: true });
  return result.code === 0 && result.stdout.trim() === 'true';
}

export async function sourceStatus(sourceRoot) {
  const [status, head, originMain, tags] = await Promise.all([
    gitTrimmed(['status', '--porcelain'], sourceRoot),
    gitTrimmed(['rev-parse', 'HEAD'], sourceRoot),
    runGit(['rev-parse', 'origin/main'], sourceRoot, { allowFailure: true }),
    gitTrimmed(['tag', '--points-at', 'HEAD'], sourceRoot),
  ]);
  return {
    clean: status.length === 0,
    status,
    head,
    originMain: originMain.code === 0 ? originMain.stdout.trim() : null,
    tags: tags ? tags.split('\n').filter(Boolean) : [],
  };
}

export async function checkSourceRepository(sourceRoot, force) {
  let state;
  try {
    state = await sourceStatus(sourceRoot);
  } catch (error) {
    throw new Error(`The harness source at ${sourceRoot} is not a git repository: ${error.message}`);
  }

  if (force) return state;

  const problems = [];
  if (!state.clean) {
    problems.push('the harness source clone is not clean');
  }
  const matchesOriginMain = state.originMain && state.originMain === state.head;
  const matchesTag = state.tags.length > 0;
  if (!matchesOriginMain && !matchesTag) {
    problems.push('HEAD is neither origin/main nor a tagged commit');
  }
  if (problems.length > 0) {
    throw new Error(
      `Refusing to use this harness source: ${problems.join('; ')}. ` +
        'Use a clean clone at origin/main or a tag, or pass --force to override this source check.',
    );
  }
  return state;
}

// A local-only install (a work repository) keeps the harness out of the project's history: harness/ and
// the personal CLAUDE.local.md are listed in the repository's own info/exclude, which is never committed
// and is shared by all worktrees of the clone.
export const LOCAL_ONLY_PATHS = ['harness/', 'CLAUDE.local.md'];
const LOCAL_ONLY_PROBES = ['harness/harness.json', 'CLAUDE.local.md'];
const EXCLUDE_HEADER = '# agent harness: local only, never committed';

// journalDir (the run journal, outside harness/) is excluded too: its run.json files name tasks and runs.
function localOnlyPaths(journalDir) {
  return journalDir ? [...LOCAL_ONLY_PATHS, `${journalDir.replace(/\/+$/u, '')}/`] : LOCAL_ONLY_PATHS;
}

export async function ensureLocalOnlyExcludes(projectRoot, journalDir = null) {
  const prefix = await gitTrimmed(['rev-parse', '--show-prefix'], projectRoot);
  const excludeRel = await gitTrimmed(['rev-parse', '--git-path', 'info/exclude'], projectRoot);
  const excludePath = path.resolve(projectRoot, excludeRel);
  let text = '';
  try {
    text = await fs.readFile(excludePath, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const present = new Set(text.split(/\r?\n/u).map((line) => line.trim()));
  const missing = localOnlyPaths(journalDir).map((rel) => `/${prefix}${rel}`).filter((line) => !present.has(line));
  if (missing.length === 0) return [];
  const header = present.has(EXCLUDE_HEADER) ? [] : [EXCLUDE_HEADER];
  const separator = text && !text.endsWith('\n') ? '\n' : '';
  await fs.mkdir(path.dirname(excludePath), { recursive: true });
  await fs.writeFile(excludePath, `${text}${separator}${[...header, ...missing].join('\n')}\n`);
  return missing;
}

// Problems that would let the harness reach the project's repository; empty when it is safely local.
export async function localOnlyProblems(projectRoot, { requireIgnored = true, journalDir = null } = {}) {
  const problems = [];
  const tracked = (await gitTrimmed(['ls-files', '--', ...localOnlyPaths(journalDir)], projectRoot)).split('\n').filter(Boolean);
  if (tracked.length > 0) {
    problems.push(`tracked in git: ${tracked.slice(0, 3).join(', ')}${tracked.length > 3 ? ` and ${tracked.length - 3} more` : ''} (untrack with: git rm -r --cached -- harness CLAUDE.local.md)`);
  }
  if (requireIgnored) {
    const probes = journalDir ? [...LOCAL_ONLY_PROBES, `${journalDir.replace(/\/+$/u, '')}/probe/run.json`] : LOCAL_ONLY_PROBES;
    for (const probe of probes) {
      const ignored = await runGit(['check-ignore', '-q', '--no-index', '--', probe], projectRoot, { allowFailure: true });
      if (ignored.code !== 0) problems.push(`not ignored by git: ${probe}`);
    }
  }
  return problems;
}
