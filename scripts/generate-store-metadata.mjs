#!/usr/bin/env node
/**
 * Derive the store "What's new" text from CHANGELOG.md.
 *
 * This is the established Fastlane pattern: CHANGELOG.md is the only source,
 * and `fastlane/metadata/android/en-US/changelogs/<versionCode>.txt` is a
 * generated artifact shared by Play, F-Droid and IzzyOnDroid. Nothing here
 * summarises or rewrites prose. It copies Keep a Changelog bullet points in
 * order, fits them into the 500-character store budget, and adds a stable,
 * tag-pinned "Full notes" footer. `--check` makes CI reject a stale artifact.
 *
 * Character count uses Unicode code points (`Array.from`), matching the
 * per-language store limit rather than JavaScript UTF-16 code units.
 *
 * Zero dependencies. `--root <dir>` is used by the unit tests.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const STORE_NOTES_LIMIT = 500;

// Keep a Changelog's user-facing sections, in its own recommended order.
// `### Tests` and similar internal sections are deliberately not store notes.
const CATEGORY_ORDER = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'];
const DEFAULT_ROOT = path.resolve(import.meta.dirname, '..');

const codePoints = (text) => Array.from(text);
const lengthInChars = (text) => codePoints(text).length;

function truncate(text, maxChars) {
  const chars = codePoints(text);
  if (chars.length <= maxChars) return text;
  const keep = Math.max(0, maxChars - 1);
  return `${chars.slice(0, keep).join('').trimEnd()}…`;
}

function parseVersion(cargoToml) {
  const match = cargoToml.match(/^version\s*=\s*"([^"]+)"$/m);
  if (!match) throw new Error('version not found in Cargo.toml');
  const version = match[1];
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`expected a numeric x.y.z version in Cargo.toml, got ${version}`);
  }
  return version;
}

function parseRepository(cargoToml) {
  const match = cargoToml.match(/^repository\s*=\s*"([^"]+)"$/m);
  if (!match) throw new Error('repository not found in Cargo.toml');
  return match[1].replace(/\/+$/, '');
}

// Mirrors android/app/build.gradle.kts: major * 10000 + minor * 100 + patch.
export function versionCode(version) {
  const [major, minor, patch] = version.split('.').map(Number);
  return major * 10_000 + minor * 100 + patch;
}

function releaseSection(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const heading = new RegExp(`^##\\s+\\[${escaped}\\](?:\\s|$)`);
  const start = lines.findIndex((line) => heading.test(line.trim()));
  if (start < 0) {
    throw new Error(`CHANGELOG.md has no released section for ${version}`);
  }
  const end = lines.findIndex((line, index) => index > start && /^##\s/.test(line));
  return lines.slice(start + 1, end === -1 ? lines.length : end);
}

// Mechanical Markdown flattening: links become their label, code/bold markers
// are removed, and wrapped lines become one line. No wording is changed.
function plainText(markdown) {
  return markdown
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function collectItems(body) {
  const groups = new Map(CATEGORY_ORDER.map((category) => [category, []]));
  let current = null;
  let buffer = [];

  const flush = () => {
    if (current && buffer.length) {
      const text = plainText(buffer.join(' '));
      if (text) groups.get(current).push(text);
    }
    buffer = [];
  };

  for (const line of body) {
    const heading = line.match(/^###\s+(.+?)\s*$/);
    if (heading) {
      flush();
      const name = heading[1].trim();
      current = CATEGORY_ORDER.includes(name) ? name : null;
      continue;
    }
    if (/^##\s/.test(line)) {
      flush();
      current = null;
      continue;
    }
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (bullet && current) {
      flush();
      buffer.push(bullet[1]);
      continue;
    }
    if (buffer.length && line.trim()) buffer.push(line.trim());
  }
  flush();

  return CATEGORY_ORDER.flatMap((category) =>
    groups.get(category).map((text) => `${category}: ${text}`),
  );
}

/**
 * Build the exact file content (without its trailing newline).
 */
export function renderStoreNotes(changelog, version, repository) {
  const items = collectItems(releaseSection(changelog, version));
  if (items.length === 0) {
    throw new Error(`no user-facing changelog items for ${version}`);
  }

  const footer = `Full notes: ${repository}/blob/v${version}/CHANGELOG.md`;
  const footerLength = lengthInChars(footer);
  if (footerLength >= STORE_NOTES_LIMIT) {
    throw new Error('the full-notes footer alone exceeds the store limit');
  }
  // Two newlines separate the notes from the footer.
  const bodyBudget = STORE_NOTES_LIMIT - footerLength - 2;

  const selected = [];
  let bodyLength = 0;

  for (const item of items) {
    const itemLength = lengthInChars(item);
    const separator = selected.length ? 1 : 0;

    if (selected.length === 0 && itemLength > bodyBudget) {
      // Never emit a link-only note: salvage as much of the first item as fits.
      selected.push(truncate(item, bodyBudget));
      bodyLength = lengthInChars(selected[0]);
      break;
    }
    if (bodyLength + separator + itemLength <= bodyBudget) {
      selected.push(item);
      bodyLength += separator + itemLength;
      continue;
    }
    const remaining = bodyBudget - bodyLength - separator;
    if (remaining >= 2) selected.push(truncate(item, remaining));
    break;
  }

  const result = `${selected.join('\n')}\n\n${footer}`;
  if (lengthInChars(result) > STORE_NOTES_LIMIT) {
    throw new Error('internal error: generated notes exceed the store limit');
  }
  return result;
}

export async function generateStoreMetadata(root, { check = false } = {}) {
  const cargoToml = await readFile(path.join(root, 'Cargo.toml'), 'utf8');
  const version = parseVersion(cargoToml);
  const repository = parseRepository(cargoToml);
  const changelog = await readFile(path.join(root, 'CHANGELOG.md'), 'utf8');
  const text = renderStoreNotes(changelog, version, repository);
  const target = path.join(
    root,
    'fastlane',
    'metadata',
    'android',
    'en-US',
    'changelogs',
    `${versionCode(version)}.txt`,
  );
  const content = `${text}\n`;
  const relative = path.relative(root, target);
  const command = 'node scripts/generate-store-metadata.mjs';

  if (check) {
    let existing;
    try {
      existing = await readFile(target, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') {
        throw new Error(`${relative} is missing; run ${command}`);
      }
      throw error;
    }
    if (existing !== content) {
      throw new Error(`${relative} is stale; run ${command}`);
    }
  } else {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content, 'utf8');
  }

  return { version, versionCode: versionCode(version), text, target, relative };
}

function parseArgs(argv) {
  let check = false;
  let root = DEFAULT_ROOT;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--check') {
      check = true;
    } else if (arg === '--root') {
      const value = argv[++index];
      if (!value) throw new Error('--root needs a directory');
      root = path.resolve(value);
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return { check, root };
}

async function main() {
  const { check, root } = parseArgs(process.argv.slice(2));
  const result = await generateStoreMetadata(root, { check });
  const count = lengthInChars(result.text);
  const verb = check ? 'OK' : 'wrote';
  console.log(`store metadata ${verb}: ${result.relative} (${count}/${STORE_NOTES_LIMIT} characters)`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    await main();
  } catch (error) {
    console.error(`store metadata: ${error.message}`);
    process.exitCode = 1;
  }
}
