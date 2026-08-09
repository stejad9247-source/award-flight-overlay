#!/usr/bin/env node
/**
 * Validate human-captured browser fixtures (no network, no browser automation).
 *
 * Usage:
 *   node scripts/validate-fixtures.mjs              # production fixture dirs
 *   node scripts/validate-fixtures.mjs --root <dir> # custom root (tests)
 *   node scripts/validate-fixtures.mjs --strict-gf-redaction
 */

import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Ajv2020Module = require('ajv/dist/2020.js');
const Ajv2020 = Ajv2020Module.default ?? Ajv2020Module;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXTENSION_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(EXTENSION_ROOT, '../..');

const SOURCE_DIRS = ['google-flights', 'amex-pointme'];
const NAME_RE =
  /^(gf|apm)_[a-z0-9]+(?:_[a-z0-9]+)*_(results|empty|error|loading|partial|logged_out|other)_\d{8}\.html$/i;

const BUILTIN_REDACTION = [
  { name: 'email', re: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i },
  { name: 'token', re: /\btoken\b/i },
  { name: 'session', re: /\bsession\b/i },
  { name: 'authorization', re: /\bauthorization\b/i },
  { name: 'cookie', re: /\bcookie\b/i },
];

const SIZE_WARN_BYTES = 50 * 1024 * 1024;

function parseArgs(argv) {
  const out = {
    root: path.join(EXTENSION_ROOT, 'tests', 'fixtures'),
    strictGfRedaction: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--root') out.root = path.resolve(argv[++i] ?? '');
    else if (a === '--strict-gf-redaction') out.strictGfRedaction = true;
    else if (a === '--help' || a === '-h') out.help = true;
  }
  return out;
}

function walkFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(p, acc);
    else acc.push(p);
  }
  return acc;
}

function loadBlocklist() {
  const file = path.join(REPO_ROOT, '.fixture-blocklist');
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}

function dirSizeBytes(dir) {
  return walkFiles(dir).reduce((n, f) => n + fs.statSync(f).size, 0);
}

function scanRedaction(text, blocklist) {
  const hits = [];
  for (const rule of BUILTIN_REDACTION) {
    if (rule.re.test(text)) hits.push(rule.name);
  }
  for (const needle of blocklist) {
    if (needle && text.includes(needle)) hits.push(`blocklist:${needle}`);
  }
  return hits;
}

function validateMeta(ajvValidate, metaPath) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch (err) {
    return { ok: false, errors: [`invalid JSON: ${err.message}`], data: null };
  }
  const ok = ajvValidate(data);
  if (!ok) {
    const errors = (ajvValidate.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message}`);
    return { ok: false, errors, data };
  }
  return { ok: true, errors: [], data };
}

export function validateFixtures(options = {}) {
  const root = options.root ?? path.join(EXTENSION_ROOT, 'tests', 'fixtures');
  const strictGfRedaction = options.strictGfRedaction ?? false;
  const errors = [];
  const warnings = [];
  const blocklist = loadBlocklist();

  const schemaPath = path.join(root, 'fixture-meta.schema.json');
  if (!fs.existsSync(schemaPath)) {
    // Allow test roots that point at a samples tree: fall back to canonical schema.
    const fallback = path.join(EXTENSION_ROOT, 'tests', 'fixtures', 'fixture-meta.schema.json');
    if (!fs.existsSync(fallback)) {
      return {
        ok: false,
        errors: [`schema missing: ${schemaPath}`],
        warnings,
        sizeBytes: 0,
      };
    }
  }
  const schemaFile = fs.existsSync(schemaPath)
    ? schemaPath
    : path.join(EXTENSION_ROOT, 'tests', 'fixtures', 'fixture-meta.schema.json');
  const schema = JSON.parse(fs.readFileSync(schemaFile, 'utf8'));
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  const ajvValidate = ajv.compile(schema);

  const sources = SOURCE_DIRS.filter((name) => fs.existsSync(path.join(root, name)));
  // If root itself holds SAMPLE_ html (tests/samples), treat root as a single scan dir.
  const scanTargets =
    sources.length > 0
      ? sources.map((name) => ({
          name,
          dir: path.join(root, name),
          hardRedaction: name === 'amex-pointme' || strictGfRedaction,
        }))
      : [
          {
            name: path.basename(root),
            dir: root,
            hardRedaction: true,
          },
        ];

  for (const target of scanTargets) {
    const files = walkFiles(target.dir).filter(
      (f) => !f.includes(`${path.sep}screenshots${path.sep}`),
    );
    const htmlFiles = files.filter((f) => f.endsWith('.html'));
    const metaFiles = files.filter((f) => f.endsWith('.meta.json'));

    const htmlStems = new Map(htmlFiles.map((f) => [path.basename(f, '.html'), f]));
    const metaStems = new Map(metaFiles.map((f) => [path.basename(f, '.meta.json'), f]));

    for (const [stem, htmlPath] of htmlStems) {
      if (!metaStems.has(stem)) {
        errors.push(`${rel(htmlPath)}: missing matching .meta.json`);
      }
      const base = path.basename(htmlPath);
      if (!NAME_RE.test(base) && !base.startsWith('SAMPLE_')) {
        warnings.push(
          `${rel(htmlPath)}: naming convention warning (expected {gf|apm}_{descriptor}_{state}_{YYYYMMDD}.html)`,
        );
      }
    }
    for (const [stem, metaPath] of metaStems) {
      if (!htmlStems.has(stem)) {
        errors.push(`${rel(metaPath)}: missing matching .html`);
      }
      const { ok, errors: metaErrors, data } = validateMeta(ajvValidate, metaPath);
      if (!ok) {
        for (const e of metaErrors) errors.push(`${rel(metaPath)}: ${e}`);
      } else if (sources.length > 0 && data?.source && data.source !== target.name) {
        errors.push(
          `${rel(metaPath)}: source "${data.source}" does not match directory "${target.name}"`,
        );
      }
    }

    for (const filePath of [...htmlFiles, ...metaFiles]) {
      const text = fs.readFileSync(filePath, 'utf8');
      const hits = scanRedaction(text, blocklist);
      if (!hits.length) continue;
      const msg = `${rel(filePath)}: redaction hit (${hits.join(', ')})`;
      const isGf = target.name === 'google-flights';
      const blocklistHit = hits.some((h) => h.startsWith('blocklist:'));
      if (!isGf || target.hardRedaction || blocklistHit) {
        errors.push(msg);
      } else {
        warnings.push(msg);
      }
    }
  }

  const sizeBytes = dirSizeBytes(root);
  if (sizeBytes > SIZE_WARN_BYTES) {
    warnings.push(
      `fixture tree size ${(sizeBytes / (1024 * 1024)).toFixed(1)}MB exceeds 50MB — consider enabling LFS in .gitattributes`,
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    sizeBytes,
  };

  function rel(p) {
    return path.relative(REPO_ROOT, p).split(path.sep).join('/');
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(`Usage: node scripts/validate-fixtures.mjs [--root dir]`);
    process.exit(0);
  }
  const result = validateFixtures(args);
  console.log(`Fixture size: ${(result.sizeBytes / 1024).toFixed(1)} KB under ${args.root}`);
  for (const w of result.warnings) console.warn(`WARN: ${w}`);
  for (const e of result.errors) console.error(`ERROR: ${e}`);
  if (result.ok) {
    console.log('fixtures:validate OK');
    process.exit(0);
  }
  console.error(`fixtures:validate FAILED (${result.errors.length} error(s))`);
  process.exit(1);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) main();
