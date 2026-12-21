import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Reader for the plan v1 contract. Reads plan.md and the indexed subplans fresh
// on every call; no caching, no writes, no network.

export const STATES = ['proposed', 'ready', 'active', 'review', 'accepted', 'blocked', 'paused'];
export const HEADERS = ['ID', 'Title', 'State', 'Depends on', 'Executor', 'Acceptor', 'Machine', 'Branch', 'Worktree', 'Brief', 'Evidence', 'Note'];
export const LEGACY_HEADERS = ['ID', 'Назва', 'Стан', 'Залежить від', 'Виконує', 'Приймає', 'Машина', 'Гілка', 'Worktree', 'Бриф', 'Доказ', 'Примітка'];
export const TRACK_HEADERS = ['Track', 'Next milestone state', 'Progress', 'Next milestone and dependency'];
export const LEGACY_TRACK_HEADERS = ['Напрям', 'Стан наступної віхи', 'Напрацьовано', 'Наступна корисна віха й залежність'];
const FIELDS = ['id', 'name', 'state', 'deps', 'actor', 'acceptor', 'machine', 'branch', 'tree', 'brief', 'evidence', 'note'];
const REQUIRED = ['id', 'name', 'state', 'actor', 'acceptor', 'brief'];
const ASSIGNED_STATES = new Set(['active', 'review']);
const NOTE_STATES = new Set(['blocked', 'paused']);

const PHASE_ID = /^[A-Z][A-Z0-9]*-[0-9]+$/;
const TASK_ID = /^[A-Z][A-Z0-9]*-[0-9]+\.[0-9A-Za-z]+$/;
const MACHINE = /^[a-z0-9][a-z0-9-]*$/;
const INDEX_OPEN = /^<!--\s*(?:plan-index|herdr-index):(\S+)(?:\s+active=(\S+))?\s*-->$/;
const INDEX_CLOSE = /^<!--\s*\/(?:plan-index|herdr-index)\s*-->$/;
const INDEX_ENTRY = /^- \[([^\]]+)\]\(([^)\s]+)\)$/;
const PLAN_MARKER = /^<!--\s*(?:plan-phase|herdr-plan):(\S+)(?:\s+phase=(\S+))?\s*-->$/;
const MARKER_LINE = /^<!--\s*(?:\/?(?:plan-index|herdr-index)\b|(?:plan-entry|herdr-plan-entry|plan-phase|herdr-plan|plan-tracks|herdr-tracks):)/;

export class PlanError extends Error {
    constructor(errors) {
        super(errors.map(formatIssue).join('\n'));
        this.errors = errors;
    }
}

export function formatIssue({ source, line, id, message }) {
    return `${source}${line ? `:${line}` : ''}${id ? ` ${id}` : ''}: ${message}`;
}

const isInside = (root, target) => {
    const rel = path.relative(root, target);
    return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
};

// Lines outside fenced code blocks, as { text, line } with 1-based line numbers.
function unfencedLines(text) {
    const result = [];
    let fence = null;
    text.split('\n').forEach((raw, index) => {
        const line = raw.replace(/\r$/, '');
        const match = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
        if (fence) {
            if (match && match[1][0] === fence[0] && match[1].length >= fence.length && !match[2].trim()) fence = null;
        } else if (match && !(match[1][0] === '`' && match[2].includes('`'))) {
            fence = match[1];
        } else {
            result.push({ text: line, line: index + 1 });
        }
    });
    return result;
}

// GitHub-style heading anchors for ATX headings outside fences.
function headingAnchors(lines) {
    const seen = new Map();
    const anchors = new Set();
    for (const { text } of lines) {
        const match = text.match(/^ {0,3}#{1,6}\s+(.*?)(?:\s+#+)?\s*$/);
        if (!match) continue;
        const base = match[1].toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').replace(/\s/g, '-');
        const count = seen.get(base) ?? 0;
        seen.set(base, count + 1);
        anchors.add(count ? `${base}-${count}` : base);
    }
    return anchors;
}

function splitRow(text) {
    const trimmed = text.trim();
    if (!trimmed.startsWith('|') || !trimmed.endsWith('|') || trimmed.length < 2) return null;
    if (trimmed.includes('\\|')) return undefined;
    return trimmed.slice(1, -1).split('|').map(cell => cell.trim());
}

function markerFamily(text) {
    const match = text.match(/^<!--\s*\/?(plan|herdr)-/);
    if (!match) return null;
    return match[1] === 'herdr' ? 'legacy' : 'neutral';
}

function mixedMarkerLine(lines) {
    const first = new Map();
    for (const { text, line } of lines) {
        if (!MARKER_LINE.test(text)) continue;
        const family = markerFamily(text);
        if (!first.has(family)) first.set(family, { text, line });
        if (first.size === 2) return line;
    }
    return null;
}

function headerKind(cells, english, legacy) {
    if (!cells || cells.length !== english.length) return 'invalid';
    if (cells.every((cell, index) => cell === english[index])) return 'english';
    if (cells.every((cell, index) => cell === legacy[index])) return 'legacy';
    let usesEnglish = false;
    let usesLegacy = false;
    cells.forEach((cell, index) => {
        if (english[index] === legacy[index]) return;
        if (cell === english[index]) usesEnglish = true;
        if (cell === legacy[index]) usesLegacy = true;
    });
    return usesEnglish && usesLegacy ? 'mixed' : 'invalid';
}

export function readPlan(worktree, planEntry) {
    const errors = [];
    const warnings = [];
    const fail = (source, line, id, message) => errors.push({ source, line, id, message });
    const throwIfErrors = () => {
        if (errors.length) throw new PlanError(errors);
    };

    let root;
    try {
        root = realpathSync(path.resolve(worktree));
        if (!statSync(root).isDirectory()) throw new Error();
    } catch {
        throw new PlanError([{ source: String(worktree), message: 'worktree is not a readable directory' }]);
    }

    const files = new Map();
    const display = abs => path.relative(root, abs).split(path.sep).join('/') || '.';

    // Resolves a relative link from a file inside root; rejects absolute, escaping and symlinked-out targets.
    const resolveLocal = (fromFile, target) => {
        let decoded;
        try {
            decoded = decodeURIComponent(target);
        } catch {
            return { error: `invalid link encoding "${target}"` };
        }
        if (!decoded || path.isAbsolute(decoded) || /^[A-Za-z]:/.test(decoded) || decoded.includes('\\') || decoded.includes('\0')) {
            return { error: `link must be a relative path: "${target}"` };
        }
        const lexical = path.resolve(path.dirname(fromFile), decoded);
        if (!isInside(root, lexical)) return { error: `link escapes worktree: "${target}"` };
        let real;
        try {
            real = realpathSync(lexical);
        } catch {
            return { error: `link target missing: "${target}"` };
        }
        if (!isInside(root, real)) return { error: `link resolves outside worktree: "${target}"` };
        if (!statSync(real).isFile()) return { error: `link target is not a file: "${target}"` };
        return { file: real };
    };

    // The run journal is ignored by Git, so a link into it is missing on a clean clone: a warning, not an error.
    let journalDir = 'logs/runs';
    try {
        const manifest = path.join(root, 'harness', 'harness.json');
        if (existsSync(manifest)) {
            const configured = JSON.parse(readFileSync(manifest, 'utf8')).journal_dir;
            if (typeof configured === 'string' && configured) journalDir = configured;
            // Only a subdirectory of the checkout counts: not the root, not outside it.
            const resolved = path.resolve(root, journalDir);
            // Same syntax as the journal writer: no parent segments, no drive-qualified or absolute path.
            const unsafe = path.isAbsolute(journalDir) || /^[A-Za-z]:/.test(journalDir) || journalDir.split(/[\\/]/).includes('..');
            if (unsafe || path.relative(root, resolved) === '' || !isInside(root, resolved)) journalDir = null;
        }
    } catch { /* an unreadable manifest keeps the default */ }
    const inJournal = (fromFile, target) => {
        if (!journalDir) return false;
        try {
            return isInside(path.resolve(root, journalDir), path.resolve(path.dirname(fromFile), decodeURIComponent(target)));
        } catch {
            return false;
        }
    };

    const load = file => {
        if (!files.has(file)) {
            const raw = readFileSync(file, 'utf8');
            const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
            const lines = unfencedLines(text);
            files.set(file, { lines, anchors: headingAnchors(lines) });
        }
        return files.get(file);
    };

    const checkedMixed = new Set();
    const checkMixedMarkers = (file, source) => {
        if (checkedMixed.has(file)) return;
        checkedMixed.add(file);
        const line = mixedMarkerLine(load(file).lines);
        if (line) fail(source, line, null, 'mixed legacy and neutral plan markers in one file');
    };

    const entryPath = planEntry ?? (existsSync(path.join(root, 'plans', 'plan.md')) ? 'plans/plan.md' : 'plan.md');
    let plan = resolveLocal(path.join(root, 'plan.md'), entryPath);
    if (plan.error) throw new PlanError([{ source: entryPath, message: plan.error }]);
    if (display(plan.file) === 'plan.md') checkMixedMarkers(plan.file, display(plan.file));
    if (display(plan.file) === 'plan.md' && load(plan.file).lines.some(
        ({ text }) => text === '<!-- plan-entry:plans/plan.md -->' || text === '<!-- herdr-plan-entry:plans/plan.md -->')) {
        plan = resolveLocal(plan.file, 'plans/plan.md');
        if (plan.error) throw new PlanError([{ source: 'plan.md', message: plan.error }]);
    }
    const planSource = display(plan.file);
    const planLines = load(plan.file).lines;
    checkMixedMarkers(plan.file, planSource);

    // Index block.
    const opens = planLines.filter(({ text }) => /^<!--\s*(?:plan-index|herdr-index):/.test(text));
    if (opens.length !== 1) {
        fail(planSource, opens[1]?.line, null, opens.length ? 'more than one plan-index block' : 'missing plan-index block');
        throwIfErrors();
    }
    const open = opens[0];
    const header = open.text.match(INDEX_OPEN);
    if (!header || header[1] !== 'v1') fail(planSource, open.line, null, 'unsupported plan-index marker (expected v1)');
    const activeId = header?.[2];
    if (!activeId) fail(planSource, open.line, null, 'plan-index marker missing active=');
    const active = activeId === 'none' ? null : activeId ?? null;
    const start = planLines.indexOf(open);
    const closeAt = planLines.findIndex((entry, index) => index > start && INDEX_CLOSE.test(entry.text));
    if (closeAt < 0) fail(planSource, open.line, null, 'plan-index block is not closed');
    throwIfErrors();

    const entries = [];
    for (const { text, line } of planLines.slice(start + 1, closeAt)) {
        if (!text.trim()) continue;
        const match = text.trim().match(INDEX_ENTRY);
        if (!match) {
            fail(planSource, line, null, 'index line must be "- [ID](path)"');
            continue;
        }
        const [, id, target] = match;
        if (!PHASE_ID.test(id)) fail(planSource, line, id, 'invalid phase ID');
        else if (entries.some(entry => entry.id === id)) fail(planSource, line, id, 'duplicate phase ID in index');
        const link = resolveLocal(plan.file, target);
        if (link.error) fail(planSource, line, id, link.error);
        else entries.push({ id, file: link.file, line });
    }
    if (!entries.length && !errors.length) fail(planSource, open.line, null, 'plan-index lists no subplans');
    if (active && !errors.length && !entries.some(entry => entry.id === active)) {
        fail(planSource, open.line, active, 'active phase is not listed in plan-index');
    }
    throwIfErrors();

    // Subplan tables.
    const phases = [];
    const rowsById = new Map();
    for (const entry of entries) {
        const source = display(entry.file);
        const { lines } = load(entry.file);
        checkMixedMarkers(entry.file, source);
        const markers = lines.filter(({ text }) => /^<!--\s*(?:plan-phase|herdr-plan):/.test(text));
        if (markers.length !== 1) {
            fail(source, markers[1]?.line, entry.id, markers.length ? 'more than one plan-phase table' : 'missing plan-phase marker');
            continue;
        }
        const marker = markers[0];
        const parsed = marker.text.match(PLAN_MARKER);
        if (!parsed || parsed[1] !== 'v1') {
            fail(source, marker.line, entry.id, 'unsupported plan-phase marker (expected v1)');
            continue;
        }
        if (parsed[2] !== entry.id) {
            fail(source, marker.line, entry.id, `marker phase "${parsed[2] ?? ''}" does not match index ID`);
            continue;
        }
        const titleLine = lines.find(({ text }) => /^#\s+\S/.test(text));
        const title = titleLine?.text.replace(/^#\s+/, '').trim().replace(new RegExp(`^${entry.id}\\s*·\\s*`), '');
        if (!title) fail(source, null, entry.id, 'missing "# " title');

        let index = lines.indexOf(marker) + 1;
        while (index < lines.length && !lines[index].text.trim()) index += 1;
        const head = lines[index] && splitRow(lines[index].text);
        const kind = headerKind(head, HEADERS, LEGACY_HEADERS);
        if (kind !== 'english' && kind !== 'legacy') {
            const message = kind === 'mixed'
                ? 'table header mixes English and legacy Ukrainian headers'
                : `table header must be either: ${HEADERS.join(' | ')} or: ${LEGACY_HEADERS.join(' | ')}`;
            fail(source, lines[index]?.line ?? marker.line, entry.id, message);
            continue;
        }
        const separator = lines[index + 1] && splitRow(lines[index + 1].text);
        if (!separator || separator.length !== HEADERS.length || separator.some(cell => !/^:?-{3,}:?$/.test(cell))) {
            fail(source, lines[index + 1]?.line ?? lines[index].line, entry.id, 'missing table separator row');
            continue;
        }

        const rows = [];
        for (index += 2; index < lines.length && lines[index].text.trim().startsWith('|'); index += 1) {
            const { text, line } = lines[index];
            const cells = splitRow(text);
            if (cells === undefined) {
                fail(source, line, null, 'escaped "|" is not allowed in cells; move the text to the brief');
                continue;
            }
            if (!cells || cells.length !== HEADERS.length) {
                fail(source, line, null, `row must have ${HEADERS.length} cells, found ${cells?.length ?? 0}`);
                continue;
            }
            const raw = Object.fromEntries(FIELDS.map((field, i) => [field, cells[i]]));
            const id = raw.id || null;
            const rowErrors = errors.length;
            const rowFail = message => fail(source, line, id, message);

            for (const field of REQUIRED) {
                if (!raw[field]) rowFail(`missing ${HEADERS[FIELDS.indexOf(field)]} (${field})`);
            }
            if (id && !TASK_ID.test(id)) rowFail('invalid task ID');
            else if (id && !id.startsWith(`${entry.id}.`)) rowFail(`task ID must start with "${entry.id}."`);
            if (raw.state && !STATES.includes(raw.state)) rowFail(`invalid state "${raw.state}" (expected ${STATES.join('/')})`);

            const deps = raw.deps ? raw.deps.split(',').map(dep => dep.trim()) : [];
            if (deps.some(dep => !TASK_ID.test(dep))) rowFail('dependencies must be comma-separated full task IDs');
            if (new Set(deps).size !== deps.length) rowFail('duplicate dependency');

            if (ASSIGNED_STATES.has(raw.state)) {
                for (const field of ['machine', 'branch', 'tree']) {
                    if (!raw[field]) rowFail(`state ${raw.state} requires ${HEADERS[FIELDS.indexOf(field)]} (${field})`);
                }
            }
            if (raw.state === 'accepted' && !raw.evidence) rowFail('state accepted requires Evidence (evidence)');
            if (NOTE_STATES.has(raw.state) && !raw.note) rowFail(`state ${raw.state} requires Note with reason and next step`);
            if (raw.machine && !MACHINE.test(raw.machine)) rowFail(`invalid machine alias "${raw.machine}"`);
            if (raw.branch && (/[\s~^:?*[\\]|\.\.|^[-/]|\/$|\.lock$|@\{/.test(raw.branch))) rowFail(`invalid branch "${raw.branch}"`);
            if (raw.tree && (path.isAbsolute(raw.tree) || /^[A-Za-z]:|\\|^~/.test(raw.tree) || raw.tree.split('/').some(part => part === '..' || part === ''))) {
                rowFail(`worktree must be a logical relative path without "..": "${raw.tree}"`);
            }

            for (const field of ['brief', 'evidence']) {
                const value = raw[field];
                if (!value) continue;
                if (/^https:\/\/\S+$/.test(value)) continue;
                const [target, fragment] = value.split(/#(.*)/s);
                let anchors = load(entry.file).anchors;
                if (target) {
                    const link = resolveLocal(entry.file, target);
                    if (link.error && field === 'evidence' && link.error.startsWith('link target missing') && inJournal(entry.file, target)) {
                        warnings.push({ source, line, id, message: `evidence: link points into the run journal, which is not tracked: "${target}"` });
                        continue;
                    }
                    if (link.error) {
                        rowFail(`${field}: ${link.error}`);
                        continue;
                    }
                    anchors = link.file.endsWith('.md') ? load(link.file).anchors : null;
                }
                let anchor = fragment;
                try {
                    anchor = fragment === undefined ? undefined : decodeURIComponent(fragment).toLowerCase();
                } catch {
                    anchor = fragment.toLowerCase();
                }
                if (anchor !== undefined && anchors && !anchors.has(anchor)) {
                    rowFail(`${field}: anchor "#${fragment}" not found`);
                }
            }

            if (errors.length !== rowErrors) continue;
            const row = {
                ...Object.fromEntries(FIELDS.map(field => [field, raw[field] || null])),
                deps,
            };
            if (rowsById.has(id)) {
                const first = rowsById.get(id);
                rowFail(`duplicate task ID (first at ${first.source}:${first.line})`);
                continue;
            }
            rowsById.set(id, { row, source, line });
            rows.push(row);
        }
        if (!rows.length && !errors.some(error => error.source === source)) fail(source, marker.line, entry.id, 'plan-phase table has no rows');
        phases.push({ id: entry.id, title: title || null, source, rows });
    }
    throwIfErrors();

    // Cross-row checks: missing dependencies, premature ready, cycles.
    for (const [id, { row, source, line }] of rowsById) {
        for (const dep of row.deps) {
            const target = rowsById.get(dep);
            if (!target) fail(source, line, id, `unknown dependency ${dep}`);
            else if (row.state === 'ready' && target.row.state !== 'accepted') {
                fail(source, line, id, `ready before dependency ${dep} is accepted (${target.row.state})`);
            }
        }
    }
    const visit = new Map();
    const walk = (id, stack) => {
        visit.set(id, 'open');
        for (const dep of rowsById.get(id).row.deps) {
            if (!rowsById.has(dep)) continue;
            if (visit.get(dep) === 'open') {
                const cycle = [...stack.slice(stack.indexOf(dep)), dep];
                const { source, line } = rowsById.get(id);
                fail(source, line, id, `dependency cycle ${cycle.join(' -> ')}`);
            } else if (!visit.has(dep)) {
                walk(dep, [...stack, dep]);
            }
        }
        visit.set(id, 'done');
    };
    for (const id of rowsById.keys()) if (!visit.has(id)) walk(id, [id]);
    throwIfErrors();

    const tracks = [];
    const markers = planLines.filter(({ text }) => text.startsWith('<!-- plan-tracks:') || text.startsWith('<!-- herdr-tracks:'));
    if (markers.length) {
        const marker = markers[0];
        const start = planLines.indexOf(marker);
        const head = splitRow(planLines[start + 1]?.text ?? '');
        const kind = headerKind(head, TRACK_HEADERS, LEGACY_TRACK_HEADERS);
        if (markers.length !== 1 || (marker.text !== '<!-- plan-tracks:v1 -->' && marker.text !== '<!-- herdr-tracks:v1 -->') || kind === 'invalid' ||
            !/^\|(?:-{3,}\|){4}$/.test((planLines[start + 2]?.text ?? '').replace(/\s/g, ''))) {
            fail(planSource, marker.line, null, 'invalid tracks table');
        } else if (kind === 'mixed') {
            fail(planSource, planLines[start + 1]?.line ?? marker.line, null, 'tracks table header mixes English and legacy Ukrainian headers');
        }
        for (const line of planLines.slice(start + 3)) {
            if (!line.text.trim().startsWith('|')) break;
            const cells = splitRow(line.text);
            if (cells?.length !== 4 || cells.some(cell => !cell) || !STATES.includes(cells[1]) ||
                tracks.some(track => track.name === cells[0])) {
                fail(planSource, line.line, null, 'invalid track, duplicate name or unknown state');
                continue;
            }
            const [name, state, current, next] = cells;
            tracks.push({ name, state, current, next });
        }
        if (!tracks.length) fail(planSource, marker.line, null, 'empty tracks table');
        throwIfErrors();
    }
    return { active, phases, tracks, warnings };
}

// Exported so a project wrapper (e.g. a legacy script path) can run the same CLI.
export function main(args) {
    if (args.length < 1 || args.length > 2) {
        console.error('usage: node harness/scripts/plan/read-plan.mjs <worktree> [relative-plan-path]');
        return 2;
    }
    try {
        console.log(JSON.stringify(readPlan(...args), null, 2));
        return 0;
    } catch (error) {
        console.error(error instanceof PlanError ? error.message : `read-plan: ${error.code ?? 'unexpected error'}`);
        return 1;
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    process.exitCode = main(process.argv.slice(2));
}
