import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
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
  return readdirSync(REAL_DIR)
    .filter((f) => f.endsWith('.html'))
    .sort();
}

function loadMeta(htmlFile: string): Record<string, unknown> {
  const metaPath = join(REAL_DIR, htmlFile.replace(/\.html$/i, '.meta.json'));
  return JSON.parse(readFileSync(metaPath, 'utf8'));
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
    expect(parsed.search.returnDate.value).toBeNull();
  });

  it('extracts a return date from a filled Return input', () => {
    const parsed = parseGoogleFlightsHtml(
      `<!doctype html><html><body>
        <section data-afo-search>
          <input aria-label="Where from?" value="JFK" />
          <input aria-label="Where to?" value="LAX" />
          <input aria-label="Departure date" value="2026-09-16" />
          <input aria-label="Return" value="2026-09-20" />
        </section>
        <section data-afo-results><ul role="list">
          <li data-afo-flight-card aria-expanded="false">
            <div aria-label="Departure time: 8:00 AM.">8:00 AM</div>
            <div aria-label="Arrival time: 11:00 AM.">11:00 AM</div>
            <div aria-label="Airline Delta">Delta</div>
            <div aria-label="Nonstop flight.">Nonstop</div>
            <div aria-label="479 US dollars">$479</div>
          </li>
        </ul></section>
      </body></html>`,
      { expectResults: true },
    );
    expect(parsed.status).toBe('ok');
    expect(parsed.search.returnDate.value).toBe('2026-09-20');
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
    expect(GF_CLASSNAME_FRAGILITY_REGISTER.some((e) => e.token.includes('pIav2d'))).toBe(true);
  });

  it('keeps selector literals only in google-flights-selectors.ts', () => {
    assertNoSelectorLiteralsOutsideConfig();
  });
});

describe('parseGoogleFlightsHtml (real human fixtures)', () => {
  const real = realHtmlFixtures();

  it('has human-captured HTML fixtures', () => {
    expect(real.length).toBeGreaterThan(0);
  });

  it('extracts search context + itinerary cards from every real results fixture', () => {
    expect(real.length).toBeGreaterThan(0);
    for (const file of real) {
      const html = readFileSync(join(REAL_DIR, file), 'utf8');
      const meta = loadMeta(file);
      const params = meta.search_params as Record<string, string>;
      const parsed = parseGoogleFlightsHtml(html, {
        expectResults: true,
        fixturePath: file,
      });
      expect(parsed.status, file).toBe('ok');
      expect(parsed.itineraries.length, file).toBeGreaterThan(0);
      expect(parsed.search.origin.layer, file).toBe('aria');
      expect(parsed.search.destination.layer, file).toBe('aria');
      // Metro searches may lack IATA in the form; only assert when we got a real code
      if (/^[A-Z]{3}$/.test(String(parsed.search.origin.value ?? ''))) {
        expect(parsed.search.origin.value, file).toBe(params.origin);
      }
      if (/^[A-Z]{3}$/.test(String(parsed.search.destination.value ?? ''))) {
        expect(parsed.search.destination.value, file).toBe(params.destination);
      }
      expect(String(parsed.search.departureDate.value), file).toContain(params.departure_date);

      const first = parsed.itineraries[0];
      expect(first.departureTime.value, file).toBeTruthy();
      expect(first.arrivalTime.value, file).toBeTruthy();
      expect(first.airline.value, file).toBeTruthy();
      expect(first.stops.value, file).not.toBeNull();
      expect(first.duration.value, file).toBeTruthy();
      expect(first.price.value, file).toBeGreaterThan(0);
      expect(first.departureTime.layer, file).toBe('aria');
      expect(first.price.layer, file).toBe('aria');
    }
  });

  it('keeps flight numbers absent on collapsed and present on expanded real cards', () => {
    const collapsed = real.filter((f) => f.includes('_collapsed_'));
    const expanded = real.filter((f) => f.includes('_expanded_'));
    expect(collapsed.length).toBeGreaterThan(0);
    expect(expanded.length).toBeGreaterThan(0);

    for (const file of collapsed) {
      const html = readFileSync(join(REAL_DIR, file), 'utf8');
      const parsed = parseGoogleFlightsHtml(html, { expectResults: true, fixturePath: file });
      // Some captures named collapsed still include one expanded row in the DOM.
      // Contract: any card reported collapsed must lack flight#/aircraft.
      for (const card of parsed.itineraries) {
        if (!card.expanded) {
          expect(card.flightNumber.value, file).toBeNull();
          expect(card.aircraft.value, file).toBeNull();
        }
      }
      expect(
        parsed.itineraries.some((c) => !c.expanded),
        `${file} should include at least one collapsed card`,
      ).toBe(true);
    }

    for (const file of expanded) {
      const html = readFileSync(join(REAL_DIR, file), 'utf8');
      const parsed = parseGoogleFlightsHtml(html, { expectResults: true, fixturePath: file });
      const expandedCards = parsed.itineraries.filter((c) => c.expanded);
      expect(expandedCards.length, file).toBeGreaterThan(0);
      const first = expandedCards[0];
      expect(first.flightNumber.value, file).toMatch(/^[A-Z0-9]{2,}\d+$/);
      expect(first.aircraft.value, file).toBeTruthy();
      expect(first.flightNumber.layer, file).toBe('structural');
    }
  });

  it('shows stable extraction layers across adjacent-date paired captures', () => {
    // Proxy for 24h stability: same route, different departure dates, same capture day.
    // True same-URL 24h re-capture is still a human follow-up.
    const pairs = [
      [
        'gf_iad_nrt_econ_oneway_20260827_collapsed_results_20260809.html',
        'gf_iad_nrt_econ_oneway_20260828_collapsed_results_20260809.html',
      ],
      [
        'gf_jfk_lax_econ_oneway_20260905_collapsed_results_20260809.html',
        'gf_jfk_lax_econ_oneway_20260906_collapsed_results_20260809.html',
      ],
    ];
    for (const [aFile, bFile] of pairs) {
      if (!real.includes(aFile) || !real.includes(bFile)) continue;
      const a = parseGoogleFlightsHtml(readFileSync(join(REAL_DIR, aFile), 'utf8'), {
        expectResults: true,
      });
      const b = parseGoogleFlightsHtml(readFileSync(join(REAL_DIR, bFile), 'utf8'), {
        expectResults: true,
      });
      expect(a.layerBreakdown.card).toEqual(b.layerBreakdown.card);
      const aCard = a.itineraries.find((c) => !c.expanded) ?? a.itineraries[0];
      const bCard = b.itineraries.find((c) => !c.expanded) ?? b.itineraries[0];
      expect(aCard.departureTime.layer).toBe(bCard.departureTime.layer);
      expect(aCard.price.layer).toBe(bCard.price.layer);
      expect(aCard.airline.layer).toBe(bCard.airline.layer);
      expect(aCard.flightNumber.value).toBeNull();
      expect(bCard.flightNumber.value).toBeNull();
    }
  });

  it('covers codeshare, red-eye +1 day, and one-stop connection city on real fixtures', () => {
    const codeshare = parseGoogleFlightsHtml(
      readFileSync(
        join(REAL_DIR, 'gf_iad_nrt_econ_oneway_20260828_expanded_results_20260809.html'),
        'utf8',
      ),
      { expectResults: true },
    );
    const withOp = codeshare.itineraries.find((c) => c.operatedBy.value);
    expect(withOp?.operatedBy.value).toBeTruthy();

    const redeye = parseGoogleFlightsHtml(
      readFileSync(
        join(REAL_DIR, 'gf_jfk_lax_econ_oneway_20260908_collapsed_results_20260809.html'),
        'utf8',
      ),
      { expectResults: true },
    );
    expect(redeye.itineraries.some((c) => c.arrivalNextDay.value === true)).toBe(true);

    const oneStop = redeye.itineraries.find((c) => (c.stops.value ?? 0) >= 1);
    expect(oneStop).toBeTruthy();
    expect(oneStop!.connectionAirports.value.length).toBeGreaterThan(0);
  });

  it('classifies expansion-state transitions from real collapsed vs expanded pairs', async () => {
    const { classifyCardPhase } = await import('../src/overlay/card-state');
    const collapsed = parseGoogleFlightsHtml(
      readFileSync(
        join(REAL_DIR, 'gf_bwi_dfw_econ_oneway_20260824_collapsed_results_20260809.html'),
        'utf8',
      ),
      { expectResults: true },
    );
    const expanded = parseGoogleFlightsHtml(
      readFileSync(
        join(REAL_DIR, 'gf_bwi_dfw_econ_oneway_20260824_expanded_results_20260809.html'),
        'utf8',
      ),
      { expectResults: true },
    );
    const c0 = collapsed.itineraries.find((c) => !c.expanded)!;
    const e0 = expanded.itineraries.find((c) => c.expanded)!;
    expect(classifyCardPhase(c0)).toBe('COLLAPSED_PARSED');
    expect(classifyCardPhase(e0)).toBe('EXPANDED_PARSED');
  });

  it('writes spike analysis matrix artifact for the report', () => {
    const rows = real.map((file) => {
      const parsed = parseGoogleFlightsHtml(readFileSync(join(REAL_DIR, file), 'utf8'), {
        expectResults: true,
        fixturePath: file,
      });
      const first = parsed.itineraries[0];
      return {
        file,
        status: parsed.status,
        cards: parsed.itineraries.length,
        origin: parsed.search.origin.value,
        destination: parsed.search.destination.value,
        date: parsed.search.departureDate.value,
        layers: {
          card: parsed.layerBreakdown.card,
          origin: parsed.search.origin.layer,
          destination: parsed.search.destination.layer,
          date: parsed.search.departureDate.layer,
          dep: first?.departureTime.layer,
          arr: first?.arrivalTime.layer,
          airline: first?.airline.layer,
          stops: first?.stops.layer,
          duration: first?.duration.layer,
          price: first?.price.layer,
          flightNumber: first?.flightNumber.layer,
          aircraft: first?.aircraft.layer,
        },
        sample: first
          ? {
              dep: first.departureTime.value,
              arr: first.arrivalTime.value,
              airline: first.airline.value,
              stops: first.stops.value,
              price: first.price.value,
              flightNumber: first.flightNumber.value,
              aircraft: first.aircraft.value,
              expanded: first.expanded,
              nextDay: first.arrivalNextDay.value,
            }
          : null,
        host: toHostItineraryPayload(parsed, 0),
      };
    });
    writeFileSync(join(REAL_DIR, '_spike-analysis.json'), JSON.stringify({ rows }, null, 2));
    expect(rows.every((r) => r.status === 'ok')).toBe(true);
  });
});
