import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { validateFixtures } from '../scripts/validate-fixtures.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const samples = path.join(__dirname, 'samples');
const prodRoot = path.join(__dirname, 'fixtures');

describe('validate-fixtures', () => {
  it('passes on empty production scaffold', () => {
    const result = validateFixtures({ root: prodRoot });
    assert.equal(result.ok, true, result.errors.join('\n'));
  });

  it('passes on synthetic valid SAMPLE fixture', () => {
    const result = validateFixtures({ root: path.join(samples, 'valid') });
    assert.equal(result.ok, true, result.errors.join('\n'));
  });

  it('fails when .html is missing a sidecar', () => {
    const result = validateFixtures({
      root: path.join(samples, 'missing-sidecar'),
    });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('missing matching .meta.json')));
  });

  it('fails redaction scan when SAMPLE html contains an email', () => {
    const result = validateFixtures({ root: path.join(samples, 'email-leak') });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('redaction hit')));
    assert.ok(result.errors.some((e) => e.includes('email')));
  });

  it('rejects meta missing required schema fields', () => {
    const result = validateFixtures({
      root: path.join(samples, 'incomplete-meta'),
    });
    assert.equal(result.ok, false);
    assert.ok(
      result.errors.some((e) => e.includes('required') || e.includes('must have required')),
      result.errors.join('\n'),
    );
  });
});
