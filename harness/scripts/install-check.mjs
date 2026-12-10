#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSafeRelativePath, normalizedSha256, readFileIfExists } from './lib/fsutil.mjs';

function usage() {
  return 'Usage: node harness/scripts/install-check.mjs [project-root]';
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(usage());
    return;
  }
  if (args.length > 1) throw new Error(usage());

  let projectRoot;
  let harnessRoot;
  if (args.length === 1) {
    projectRoot = path.resolve(args[0]);
    harnessRoot = path.join(projectRoot, 'harness');
  } else {
    const scriptDir = path.dirname(fileURLToPath(import.meta.url));
    harnessRoot = path.resolve(scriptDir, '..');
    projectRoot = path.resolve(harnessRoot, '..');
  }

  const manifestPath = path.join(harnessRoot, 'harness.json');
  const manifestContent = await readFileIfExists(manifestPath);
  if (!manifestContent) throw new Error(`Missing harness manifest: ${manifestPath}`);

  let manifest;
  try {
    manifest = JSON.parse(manifestContent.toString('utf8'));
  } catch (error) {
    throw new Error(`Cannot parse harness/harness.json: ${error.message}`);
  }
  if (!manifest.files || typeof manifest.files !== 'object' || Array.isArray(manifest.files)) {
    throw new Error('harness/harness.json does not contain a files object');
  }

  const clean = [];
  const localDifferences = [];
  const modified = [];
  const missing = [];
  const missingLocal = [];

  for (const relPath of Object.keys(manifest.files).sort()) {
    assertSafeRelativePath(relPath);
    const expected = manifest.files[relPath];
    const content = await readFileIfExists(path.join(harnessRoot, relPath));
    if (!content) {
      if (expected === 'local') missingLocal.push(relPath);
      else missing.push(relPath);
      continue;
    }
    if (expected === 'local') {
      localDifferences.push(relPath);
      continue;
    }
    if (normalizedSha256(content) === expected) clean.push(relPath);
    else modified.push(relPath);
  }

  console.log(`Harness check for ${path.basename(projectRoot)}`);
  console.log(`Clean files: ${clean.length}`);
  if (localDifferences.length > 0) {
    console.log('Allowed local differences:');
    for (const relPath of localDifferences) console.log(`  ${relPath}`);
  }
  if (missingLocal.length > 0) {
    console.log('Allowed local files missing:');
    for (const relPath of missingLocal) console.log(`  ${relPath}`);
  }
  if (modified.length > 0) {
    console.log('Modified files:');
    for (const relPath of modified) console.log(`  ${relPath}`);
  }
  if (missing.length > 0) {
    console.log('Missing files:');
    for (const relPath of missing) console.log(`  ${relPath}`);
  }

  if (modified.length === 0 && missing.length === 0) {
    console.log('Result: clean or only local-marked differences');
  } else {
    console.log('Result: harness files differ from the manifest');
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`install-check: ${error.message}`);
  process.exitCode = 1;
});
