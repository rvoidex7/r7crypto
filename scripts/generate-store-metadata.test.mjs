#!/usr/bin/env node
/** Unit and CLI checks for the CHANGELOG.md -> Fastlane store notes generator. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  generateStoreMetadata,
  renderStoreNotes,
  STORE_NOTES_LIMIT,
  versionCode,
} from './generate-store-metadata.mjs';

const SCRIPT = fileURLToPath(import.meta.url).replace(/\.test\.mjs$/, '.mjs');
const REPOSITORY = 'https://example.com/r7crypto';

const FIXTURE_CHANGELOG = `# Changelog

## [Unreleased]

### Added
- future work that must not ship in a released version

## [1.2.3] - 2026-01-01

### Added
- First visible change with [a link](https://example.com/docs) and \`code\`.
- ${'x'.repeat(900)}

### Tests
- internal test detail that must not reach stores

## [1.2.2] - 2025-12-01

### Added
- older release
`;

const FIXTURE_CARGO = `[package]
name = "r7crypto"
version = "1.2.3"
repository = "${REPOSITORY}"

[dependencies]
getrandom = "0.2"
`;

test('versionCode mirrors the Gradle derivation', () => {
  assert.equal(versionCode('1.2.3'), 10203);
  assert.equal(versionCode('0.6.0'), 600);
});

test('renders only user-facing sections and strips Markdown mechanically', () => {
  const text = renderStoreNotes(FIXTURE_CHANGELOG, '1.2.3', REPOSITORY);
  assert.ok(text.startsWith('Added: First visible change with a link and code.'));
  assert.ok(!text.includes('future work'));
  assert.ok(!text.includes('internal test detail'));
  assert.ok(!text.includes('['));
  assert.ok(text.endsWith('Full notes: https://example.com/r7crypto/blob/v1.2.3/CHANGELOG.md'));
  assert.ok(Array.from(text).length <= STORE_NOTES_LIMIT);
});

test('truncates instead of emitting a link-only note', () => {
  const text = renderStoreNotes(FIXTURE_CHANGELOG, '1.2.3', REPOSITORY);
  const body = text.split('\n\n')[0];
  assert.ok(body.startsWith('Added: '));
  assert.ok(body.includes('…'));
  assert.ok(body.length > 40);
});

test('counts Unicode code points, not UTF-16 units', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'r7-store-metadata-'));
  await writeFile(
    path.join(root, 'Cargo.toml'),
    FIXTURE_CARGO.replace('1.2.3', '1.2.4'),
  );
  await writeFile(
    path.join(root, 'CHANGELOG.md'),
    FIXTURE_CHANGELOG
      .replace('## [1.2.3]', '## [1.2.4]')
      .replace('First visible change', '🔐 First visible change'),
  );
  const result = await generateStoreMetadata(root);
  assert.ok(Array.from(result.text).length <= STORE_NOTES_LIMIT);
  assert.ok(result.text.includes('🔐'));
  assert.equal(result.versionCode, 10204);
  const file = await readFile(result.target, 'utf8');
  assert.equal(file, `${result.text}\n`);
});

test('--check rejects a stale artifact and accepts a freshly generated one', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'r7-store-metadata-check-'));
  await mkdir(path.join(root, 'fastlane'), { recursive: true });
  await writeFile(path.join(root, 'Cargo.toml'), FIXTURE_CARGO);
  await writeFile(path.join(root, 'CHANGELOG.md'), FIXTURE_CHANGELOG);

  const generate = spawnSync(process.execPath, [SCRIPT, '--root', root]);
  assert.equal(generate.status, 0, generate.stderr.toString());

  const target = path.join(root, 'fastlane/metadata/android/en-US/changelogs/10203.txt');
  await writeFile(target, 'stale\n');
  const stale = spawnSync(process.execPath, [SCRIPT, '--root', root, '--check']);
  assert.equal(stale.status, 1);
  assert.match(stale.stderr.toString(), /is stale/);

  const regenerate = spawnSync(process.execPath, [SCRIPT, '--root', root]);
  assert.equal(regenerate.status, 0, regenerate.stderr.toString());

  const check = spawnSync(process.execPath, [SCRIPT, '--root', root, '--check']);
  assert.equal(check.status, 0, check.stderr.toString());
});
