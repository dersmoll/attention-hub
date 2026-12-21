#!/usr/bin/env node
// Registers the lead of a project on this machine, so the usage watcher (scripts/watch.mjs in the
// harness source) knows whom to tell about quota and context limits. The register is machine-local:
// ~/.agent-harness/leads.json (AGENT_HARNESS_HOME overrides the folder).
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function usage() {
  return [
    'Usage:',
    '  node harness/scripts/orca/lead.mjs register [--project <root>] [--session <orca-session-id>] [--task <id>] [--agent <id>]',
    '  node harness/scripts/orca/lead.mjs unregister [--project <root>]',
    '  node harness/scripts/orca/lead.mjs list [--json]',
    '',
    'register: the session in ORCA_AGENT_SESSION_ID (or --session) becomes the lead of the project',
    '(default: the current folder, or the folder above harness/ when run from inside it). A successor',
    'registers again after a handover; the newest registration replaces the old one.',
  ].join('\n');
}

export function leadsFile(env = process.env) {
  return path.join(env.AGENT_HARNESS_HOME || path.join(os.homedir(), '.agent-harness'), 'leads.json');
}

export async function readLeads(file = leadsFile()) {
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLeads(file, leads) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}`;
  await fs.writeFile(temp, `${JSON.stringify(leads, null, 2)}\n`);
  await fs.rename(temp, file);
}

function sameRoot(a, b) {
  const norm = (value) => path.resolve(value).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? norm(a).toLowerCase() === norm(b).toLowerCase() : norm(a) === norm(b);
}

function parseArgs(argv) {
  const [action, ...rest] = argv;
  const options = { action, json: false };
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === '--json') options.json = true;
    else if (['--project', '--session', '--task', '--agent'].includes(arg)) {
      const value = rest[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`);
      options[arg.slice(2)] = value;
      index += 1;
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function defaultProject() {
  const cwd = process.cwd();
  return path.basename(cwd) === 'harness' ? path.dirname(cwd) : cwd;
}

export async function main(argv, env = process.env) {
  const options = parseArgs(argv);
  const file = leadsFile(env);
  const leads = await readLeads(file);
  if (options.action === 'list') {
    if (options.json) console.log(JSON.stringify(leads, null, 2));
    else if (!leads.length) console.log('No leads registered on this machine.');
    else for (const lead of leads) console.log(`${lead.project}  ${lead.agent ?? '?'}  ${lead.session}  since ${lead.registeredAt}${lead.task ? `  task ${lead.task}` : ''}`);
    return 0;
  }
  const project = path.resolve(options.project ?? defaultProject());
  if (options.action === 'unregister') {
    const rest = leads.filter((lead) => !sameRoot(lead.project, project));
    await writeLeads(file, rest);
    console.log(rest.length === leads.length ? `No lead was registered for ${project}.` : `Lead of ${project} unregistered.`);
    return 0;
  }
  if (options.action === 'register') {
    const session = options.session ?? env.ORCA_AGENT_SESSION_ID;
    if (!session) {
      console.error('No Orca session: run this from an Orca chat (ORCA_AGENT_SESSION_ID) or pass --session <id>.');
      return 2;
    }
    // Claude Code marks its shells with CLAUDECODE; other clients pass --agent.
    const agent = options.agent ?? (env.CLAUDECODE ? 'claude' : null);
    const entry = {
      project,
      session,
      agent,
      environment: env.ORCA_ENVIRONMENT || 'local',
      task: options.task ?? null,
      registeredAt: new Date().toISOString(),
    };
    const previous = leads.find((lead) => sameRoot(lead.project, project));
    await writeLeads(file, [...leads.filter((lead) => !sameRoot(lead.project, project)), entry]);
    console.log(
      previous && previous.session !== session
        ? `Lead of ${project}: ${session} (replaces ${previous.session}).`
        : `Lead of ${project}: ${session}.`,
    );
    return 0;
  }
  console.error(usage());
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(error.message);
      process.exit(2);
    },
  );
}
