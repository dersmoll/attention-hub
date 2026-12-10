import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export function toPosixPath(value) {
  return value.split(path.sep).join('/');
}

export function normalizeBuffer(buffer) {
  let start = 0;
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    start = 3;
  }
  return buffer.subarray(start).toString('utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function normalizedSha256(buffer) {
  return createHash('sha256').update(normalizeBuffer(buffer), 'utf8').digest('hex');
}

export async function fileExists(filePath) {
  try {
    const stat = await fs.lstat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

export async function directoryExists(dirPath) {
  try {
    const stat = await fs.lstat(dirPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

export async function readFileIfExists(filePath) {
  try {
    return await fs.readFile(filePath);
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function writeFileIfChanged(filePath, content) {
  const next = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
  const current = await readFileIfExists(filePath);
  if (current && current.equals(next)) return false;
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, next);
  return true;
}

export function assertSafeRelativePath(relPath) {
  if (
    typeof relPath !== 'string' ||
    relPath.length === 0 ||
    relPath.startsWith('/') ||
    relPath.startsWith('\\') ||
    relPath.includes('\\') ||
    relPath.includes('\0') ||
    /^[A-Za-z]:[\\/]/.test(relPath) ||
    relPath.split('/').includes('..') ||
    relPath.split('\\').includes('..')
  ) {
    throw new Error(`Unsafe relative path: ${relPath}`);
  }
}

export async function removeEmptyParents(filePath, stopDir) {
  let current = path.resolve(path.dirname(filePath));
  const stop = path.resolve(stopDir);
  while (current !== stop) {
    const relative = path.relative(stop, current);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return;
    try {
      await fs.rmdir(current);
    } catch {
      return;
    }
    current = path.dirname(current);
  }
}
