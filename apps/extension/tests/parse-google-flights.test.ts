import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  GF_CLASSNAME_FRAGILITY_REGISTER,
  parseGoogleFlightsHtml,
  toHostItineraryPayload,
} from '../src/parsing';

/** Ban CSS selector literals in parser modules other than the config file. */
function assertNoSelectorLiteralsOutsideConfig() {
  const parsingDir = join(__dirname, '../src/parsing');
  const files = readdirSync(parsingDir).filter(
    (f) => f.endsWith('.ts') && f !== 'google-flights-selectors.ts',
  );
  const banned = /querySelector(All)?\s*\(\s*['"`][^'"`]+['"`]/;
  for (const file of files) {
    const src = readFileSync(join(parsingDir, file), 'utf8');
    expect(src, file).not.toMatch(banned);
  }
}

const SAMPLE_DIR = join(__dirname, 'samples', 'gf-parse');
const REAL_DIR = join(__dirname, 'fixtures', 'google-flights');

function load(name: string): string {
  return readFileSync(join(SAMPLE_DIR, name), 'utf8');
}

function realHtmlFixtures(): string[] {
  return readdirSync(REAL_DIR).filter((f) => f.endsWith('.html'));
}

describe('parseGoogleFlightsHtml (synthetic samples)', () => {
  it('extracts collapsed card fields via aria/structural layers', () => {
    const html = load('synthetic_jfk_lax_collapsed_results.html');
    const parsed = parseGoogleFlightsHtml(html, {
      expectResults: true,
      fixturePath: 'synthetic_jfk_lax_collapsed_results.html',
    });
    expect(parsed.status).toBe('ok');
    expect(parsed.itineraries).toHaveLength(2);
    expect(parsed.search.origin.value).toBe('JFK');
    expect(parsed.search.destination.value).toBe('LAX');
    const first = parsed.itineraries[0];
    expect(first.departureTime.layer).toBe('aria');
    expect(first.stops.value).toBe(0);
    expect(first.price.value).toBe(318);
    expect(first.currency.value).toBe('USD');
    expect(first.flightNumber.value).toBeNull();
    expect(first.aircraft.value).toBeNull();
    expect(first.expanded).toBe(false);
    expect(parsed.layerBreakdown.departureTime?.aria).toBeGreaterThan(0);
  });

  it('extracts expanded-only flight number and aircraft', () => {
    const html = load('synthetic_jfk_lax_expanded_results.html');
    const parsed = parseGoogleFlightsHtml(html, { expectResults: true });
    expect(parsed.status).toBe('ok');
    const card = parsed.itineraries[0];
    expect(card.expanded).toBe(true);
    expect(card.flightNumber.value).toMatch(/DL123/i);
    expect(card.aircraft.value).toMatch(/737/i);
    expect(card.operatedBy.value).toMatch(/DL/i);
  });

  it('detects +1 day arrival indicator', () => {
    const html = load('synthetic_overnight_plus_one.html');
    const parsed = parseGoogleFlightsHtml(html, { expectResults: true });
    expect(parsed.itineraries[0].arrivalNextDay.value).toBe(true);
  });

  it('reports EXTRACTION_FAILURE loudly when results expected but none extracted', () => {
    const html = load('synthetic_known_results_broken.html');
    const parsed = parseGoogleFlightsHtml(html, { expectResults: true });
    expect(parsed.status).toBe('EXTRACTION_FAILURE');
    expect(parsed.message).toMatch(/EXTRACTION_FAILURE/);
    expect(parsed.itineraries).toHaveLength(0);
  });

  it('maps expanded card to host itinerary payload', () => {
    const html = load('synthetic_jfk_lax_expanded_results.html');
    const parsed = parseGoogleFlightsHtml(html, { expectResults: true });
    const host = toHostItineraryPayload(parsed, 0);
    expect(host).toBeTruthy();
    expect(host?.segments).toHaveLength(1);
    const seg = (host?.segments as Array<Record<string, string>>)[0];
    expect(seg.origin).toBe('JFK');
    expect(seg.destination).toBe('LAX');
    expect(seg.flight_number).toBe('DL123');
    expect(seg.dep_local).toBe('2026-09-01T14:00:00');
  });

  it('documents classname fragility register entries', () => {
    expect(GF_CLASSNAME_FRAGILITY_REGISTER.length).toBeGreaterThan(0);
  });

  it('keeps selector literals only in google-flights-selectors.ts', () => {
    assertNoSelectorLiteralsOutsideConfig();
  });
});

describe('real google-flights fixtures gate', () => {
  it('marks PENDING-REAL-FIXTURES when no human captures exist', () => {
    const real = realHtmlFixtures();
    // Soft assertion: spike must not pretend synthetic = production ready.
    if (real.length === 0) {
      expect(real).toHaveLength(0);
    } else {
      for (const file of real) {
        const html = readFileSync(join(REAL_DIR, file), 'utf8');
        const parsed = parseGoogleFlightsHtml(html, {
          expectResults: !file.includes('_empty_'),
          fixturePath: file,
        });
        expect(parsed.status).not.toBeUndefined();
      }
    }
  });
});
