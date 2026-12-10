import { execFile } from 'node:child_process';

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
