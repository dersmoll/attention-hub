#!/usr/bin/env node
// Hands a lead's task to one successor chat in Orca: launches it once per handoff, reads the launch receipt
// itself and refuses a second launch for the same project. Leads use this instead of a raw
// `orca agent launch`, which got two successors whenever the receipt was misread or the handoff was edited
// after the launch. The launch log is machine-local: ~/.agent-harness/rollover.json (AGENT_HARNESS_HOME
// overrides the folder).
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// A second launch for the same project inside this window needs --force: the first successor is still taking over.
// That successor itself (its ORCA_AGENT_SESSION_ID is the recorded session) may roll over without --force.
export const GUARD_MINUTES = 120;
export const LOCK_STALE_MINUTES = 10;
// Exit codes: the guard state could not be saved before the launch (nothing launched) / after it (launched).
export const STATE_UNWRITABLE = 4;
export const STATE_LOST = 5;

function usage() {
  return [
    'Usage:',
    '  node harness/scripts/orca/rollover.mjs --handoff <file> --model <id> [--effort <level>] [--agent <id>]',
    '         [--prompt <text>] [--project <root>] [--dry-run] [--force] [--json]',
    '',
    'Write the handoff first: it is final before the launch. Its "**Agreed delegation:**" and "**Next step:**" lines',
    '(core/templates/handoff.md) go into the successor\'s prompt; --prompt adds text after them. --agent defaults',
    'to the client of the calling chat. The script launches one successor chat in the',
    'current worktree, checks the receipt (a structured chat) and records the launch. It never retries: when the',
    `receipt is unclear, check \`orca agent list\` before anything else. Within ${GUARD_MINUTES} minutes of a launch for the`,
    'same project it refuses another one (--force overrides after you checked that no successor runs); send late',
    'changes to the successor with `orca agent send <session> "<text>"` instead.',
  ].join('\n');
}

export function rolloverFile(env = process.env) {
  return path.join(env.AGENT_HARNESS_HOME || path.join(os.homedir(), '.agent-harness'), 'rollover.json');
}

async function readLog(file) {
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLog(file, log) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}`;
  await fs.writeFile(temp, `${JSON.stringify(log, null, 2)}\n`);
  await fs.rename(temp, file);
}

function sameRoot(a, b) {
  const norm = (value) => path.resolve(value).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? norm(a).toLowerCase() === norm(b).toLowerCase() : norm(a) === norm(b);
}

function defaultProject(cwd) {
  return path.basename(cwd) === 'harness' ? path.dirname(cwd) : cwd;
}

function parseArgs(argv) {
  const options = { dryRun: false, force: false, json: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--force') options.force = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (['--handoff', '--model', '--effort', '--agent', '--prompt', '--project'].includes(arg)) {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`);
      options[arg.slice(2)] = value;
      index += 1;
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

/** The successor's session id when the receipt is a structured chat, else null. */
export function readReceipt(stdout) {
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return { ok: false, why: 'the launch printed no JSON receipt' };
  }
  const outcome = parsed?.result?.outcome;
  if (!parsed?.ok || !outcome) return { ok: false, why: 'the receipt has no outcome', parsed };
  if (outcome.kind !== 'structured') {
    return { ok: false, why: `the successor is a ${outcome.kind}, not a chat (${parsed.result?.receipt?.detail ?? 'no detail'})`, parsed, session: outcome.sessionId ?? null };
  }
  return { ok: true, session: outcome.sessionId ?? null, parsed };
}

/** The text of a "- **Label:** ..." item of the handoff, with its indented continuation lines, or null. */
export function handoffField(text, label) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.replace(/^[-*]\s+/, '').startsWith(`**${label}:**`));
  if (start < 0) return null;
  const parts = [lines[start].slice(lines[start].indexOf(`**${label}:**`) + label.length + 5)];
  for (const line of lines.slice(start + 1)) {
    if (!/^\s+\S/.test(line)) break;
    parts.push(line);
  }
  const value = parts.map((part) => part.trim()).filter(Boolean).join(' ');
  // An untouched template placeholder is not an answer.
  return value && !/^<[^>]*>$/.test(value) ? value : null;
}

export function successorPrompt({ name, rel, delegation, next }) {
  return [
    `You are the new lead (orchestrator) for ${name}. Read and execute the handoff file ${rel} (in this checkout).`,
    'You own the result: you plan, delegate and accept the work, and what the owner already agreed still holds.',
    `Agreed delegation: ${delegation}`,
    `Next step: ${next}`,
  ].join('\n');
}

// Orca knows which client runs the calling chat. Environment markers do not: CODEX_HOME is set in Claude chats too.
async function callerAgent(command, pre, cwd, env) {
  const session = env.ORCA_AGENT_SESSION_ID;
  if (!session) return null;
  const run = await runOrca(command, [...pre, 'agent', 'show', session, '--json'], cwd, env);
  try {
    const { places } = JSON.parse(run.stdout).result;
    return places.find((place) => place.orcaSessionId === session)?.agent ?? null;
  } catch {
    return null;
  }
}

async function projectName(root) {
  try {
    return JSON.parse(await fs.readFile(path.join(root, 'harness', 'harness.json'), 'utf8')).project || path.basename(root);
  } catch {
    return path.basename(root);
  }
}

function orcaCommand(env) {
  const command = env.ORCA_CLI_COMMAND || 'orca';
  // A test double may be a Node script.
  return /\.m?js$/i.test(command) ? [process.execPath, command] : [command];
}

export async function rollover(options, env = process.env, now = Date.now()) {
  if (!options.handoff) throw new Error('--handoff is required: write the handoff file first');
  if (!options.model) throw new Error('--model is required (the successor model id)');
  const project = path.resolve(options.project || defaultProject(process.cwd()));
  const handoff = path.resolve(project, options.handoff);
  const stat = await fs.stat(handoff).catch(() => null);
  if (!stat?.isFile()) throw new Error(`No handoff file at ${handoff}`);
  const rel = path.relative(project, handoff).split(path.sep).join('/');

  const [command, ...pre] = orcaCommand(env);
  const agent = options.agent || (await callerAgent(command, pre, project, env));
  if (!agent) throw new Error('Cannot tell which client runs this chat: pass --agent <id> (claude, codex, ...). Nothing was launched');
  if ((agent === 'codex' && /^claude-/.test(options.model)) || (agent === 'claude' && /^gpt-/.test(options.model))) {
    throw new Error(`Model ${options.model} does not run in ${agent}: pass a matching --model or --agent. Nothing was launched`);
  }
  const text = await fs.readFile(handoff, 'utf8');
  const delegation = handoffField(text, 'Agreed delegation');
  const next = handoffField(text, 'Next step');
  const missing = [!delegation && '"- **Agreed delegation:** ..."', !next && '"- **Next step:** ..."'].filter(Boolean);
  if (missing.length) throw new Error(`Add to ${rel}: ${missing.join(' and ')} (keep the English label; "none" is a valid delegation). Nothing was launched`);
  const base = successorPrompt({ name: await projectName(project), rel, delegation, next });
  const prompt = options.prompt ? `${base}\n${options.prompt}` : base;

  const file = rolloverFile(env);
  const lock = await takeLock(file);
  if (!lock) {
    return {
      status: 3,
      message: [
        'Refused: another rollover for this machine is running right now (lock ' + `${file}.lock).`,
        'Wait for it, then check `orca agent list` and the launch log before launching anything.',
      ].join('\n'),
    };
  }
  try {
    return await guardedRollover({ options, env, now, project, rel, file, agent, prompt, command, pre });
  } finally {
    await fs.unlink(lock).catch(() => {});
  }
}

async function guardedRollover({ options, env, now, project, rel, file, agent, prompt, command, pre }) {
  const log = await readLog(file);
  const last = log.filter((entry) => sameRoot(entry.project, project)).sort((a, b) => b.at.localeCompare(a.at))[0];
  // The successor of that launch rolling over in turn is not a second successor: the guard holds only for others.
  const callerIsSuccessor = Boolean(last?.session && env.ORCA_AGENT_SESSION_ID && last.session === env.ORCA_AGENT_SESSION_ID);
  if (last && !options.force && !callerIsSuccessor) {
    const minutes = (now - Date.parse(last.at)) / 60000;
    if (minutes < GUARD_MINUTES) {
      const who = last.session ? `session ${last.session}` : 'a successor whose receipt was unclear';
      return {
        status: 3,
        message: [
          `Refused: ${who} was launched for this project ${Math.round(minutes)} min ago (handoff ${last.handoff}).`,
          last.session
            ? `Send late changes to it: orca agent send ${last.session} "<text>".`
            : 'Check `orca agent list` for it before anything else.',
          'Use --force only after checking that no successor runs.',
        ].join('\n'),
      };
    }
  }

  const args = ['agent', 'launch', '--agent', agent, '--model', options.model];
  if (options.effort) args.push('--effort', options.effort);
  args.push('--worktree', 'current', '--surface', 'chat', '--prompt', prompt, '--json');
  if (options.dryRun) return { status: 0, message: `Would run: ${[command, ...pre, ...args].join(' ')}` };

  // Reserve the launch in the log before calling Orca: when the guard state cannot be persisted, nothing is launched.
  const entry = { project, handoff: rel, at: new Date(now).toISOString(), session: null, ok: false, pending: true };
  try {
    await writeLog(file, [...log, entry].slice(-50));
  } catch (error) {
    return {
      status: STATE_UNWRITABLE,
      message: `Refused: the launch guard cannot be saved to ${file} (${error.message}). Nothing was launched. Fix that path and retry.`,
    };
  }

  const run = await runOrca(command, [...pre, ...args], project, env);
  if (run.error?.code === 'ENOENT') {
    // The CLI never started: release the reservation so a retry is possible.
    await writeLog(file, log.slice(-50)).catch(() => {});
    return { status: 1, session: null, message: `Launch failed: ${run.error.message}. Nothing was launched; fix the Orca CLI path and retry.` };
  }
  const receipt = readReceipt(run.stdout ?? '');
  // Keep every other attempt, clear or not: an unclear receipt may still have started a chat.
  const final = { ...entry, session: receipt.session ?? null, ok: receipt.ok };
  delete final.pending;
  try {
    await writeLog(file, [...log, final].slice(-50));
  } catch (error) {
    return {
      status: STATE_LOST,
      session: receipt.session ?? null,
      message: [
        `Launched, but the receipt could not be saved to ${file} (${error.message}).`,
        receipt.session ? `The successor is session ${receipt.session}.` : `The receipt was unclear: ${receipt.why}. Run \`orca agent list\` to find it.`,
        'Do not launch again; the guard may not know about it.',
      ].join('\n'),
    };
  }
  if (receipt.ok) {
    return {
      status: 0,
      session: receipt.session,
      message: `Successor launched: session ${receipt.session} (a chat in the current worktree). Do not launch again; stop here.`,
    };
  }
  return {
    status: 1,
    session: receipt.session ?? null,
    message: [
      `Launch unclear: ${receipt.why}.`,
      `Do not launch again. Run \`orca agent list\` and look for a new chat in this worktree first.`,
      run.stderr ? `stderr: ${run.stderr.trim().slice(0, 400)}` : '',
      run.stdout ? `stdout: ${run.stdout.trim().slice(0, 400)}` : '',
    ].filter(Boolean).join('\n'),
  };
}

function runOrca(command, args, cwd, env) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env });
    // Not spawn's own `timeout`: its timer survives a failed start and keeps the process alive for two minutes.
    const timer = setTimeout(() => child.kill(), 120_000);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk) => (stderr += chunk));
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ error, stdout, stderr });
    });
    child.on('close', () => {
      clearTimeout(timer);
      resolve({ stdout, stderr });
    });
  });
}

// One rollover at a time per machine: an exclusive lock file next to the log. A lock older than
// LOCK_STALE_MINUTES (a crashed process) is taken over. Returns the lock path, or null when it is held.
async function takeLock(file) {
  const lock = `${file}.lock`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await fs.open(lock, 'wx');
      await handle.writeFile(JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
      await handle.close();
      return lock;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const stat = await fs.stat(lock).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > LOCK_STALE_MINUTES * 60000) await fs.unlink(lock).catch(() => {});
      else if (stat) return null;
    }
  }
  return null;
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`${error.message}\n\n${usage()}`);
    process.exit(2);
  }
  if (options.help) {
    console.log(usage());
    return;
  }
  try {
    const result = await rollover(options);
    if (options.json) console.log(JSON.stringify({ status: result.status, session: result.session ?? null, message: result.message }));
    else (result.status === 0 ? console.log : console.error)(result.message);
    process.exit(result.status);
  } catch (error) {
    console.error(`${error.message}\n\n${usage()}`);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
