import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AwardOffer } from '@afo/contracts';
import { OverlayController } from '../src/overlay/controller';
import { BADGE_ATTR } from '../src/overlay/badge';

const SAMPLE_DIR = join(__dirname, 'samples', 'gf-parse');

const baseOffer: AwardOffer = {
  offer_id: 'o1',
  provider_id: 'mock',
  provider_display_name: 'Mock Award Provider',
  program: 'aa_aadvantage',
  points: 45000,
  taxes_fees: 5.6,
  tax_currency: 'USD',
  cabin: 'economy',
  segments: [],
  observed_at: '2026-08-09T12:00:00Z',
  freshness_ttl_seconds: 900,
  verification_status: 'ESTIMATED',
  confidence: 0.8,
  source_metadata: {},
  provenance: {
    provider_id: 'mock',
    provider_display_name: 'Mock',
    observed_at: '2026-08-09T12:00:00Z',
    ingest_method: 'mock',
  },
  match: { verdict: 'POSSIBLE_MATCH', confidence: 0.4, explanation: 'pre', signals: [] },
};

function loadDoc(name: string): Document {
  const html = readFileSync(join(SAMPLE_DIR, name), 'utf8');
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('OverlayController badge rendering', () => {
  it('renders POSSIBLE_MATCH estimated badge for collapsed results', async () => {
    const doc = loadDoc('synthetic_jfk_lax_collapsed_results.html');
    let fetchCount = 0;
    const controller = new OverlayController({
      document: doc,
      debounceMs: 0,
      maxCards: 1,
      onOpenSidePanel: () => undefined,
      fetchMatch: async ({ phase }) => {
        fetchCount += 1;
        expect(phase).toBe('COLLAPSED_PARSED');
        return {
          offers: [
            {
              ...baseOffer,
              segments: [
                {
                  origin: 'JFK',
                  destination: 'LAX',
                  dep_local: '2026-09-01T14:00:00',
                  arr_local: '2026-09-01T17:00:00',
                  marketing_carrier: 'DL',
                  operating_carrier: 'DL',
                  flight_number: null,
                },
              ],
            },
          ],
          comparisons: [
            {
              offer_id: 'o1',
              match: {
                verdict: 'POSSIBLE_MATCH',
                confidence: 0.6,
                explanation: 'route window',
                signals: [],
              },
            },
          ],
          notes: [],
          apiOffline: false,
        };
      },
    });

    const parsed = await controller.runOnce();
    expect(parsed.status).toBe('ok');
    const badge = doc.querySelector(`[${BADGE_ATTR}]`);
    expect(badge).toBeTruthy();
    expect(badge?.textContent ?? '').toMatch(/est\./i);
    expect(badge?.textContent ?? '').not.toMatch(/Aug /);
    // Chip names the host departure it matched, so a bottom-of-card chip is unambiguous.
    expect(badge?.textContent ?? '').toMatch(/2:00\s*PM/i);
    expect(badge?.parentElement).toBe(doc.querySelector('[data-afo-flight-card]'));
    expect(doc.querySelector('[data-afo-flight-card]')?.contains(badge)).toBe(true);
    await controller.runOnce();
    expect(fetchCount).toBe(1);

    const li = doc.querySelector('[data-afo-flight-card]');
    expect(li).toBeTruthy();
    li?.append(' 418 kg CO2e (+28% emissions)');
    await controller.runOnce();
    expect(fetchCount).toBe(1);

    const clone = li!.cloneNode(true) as Element;
    clone.querySelector(`[${BADGE_ATTR}]`)?.remove();
    li!.replaceWith(clone);
    await controller.runOnce();
    expect(fetchCount).toBe(1);
    expect(clone.querySelector(`[${BADGE_ATTR}]`)).toBeTruthy();

    clone.querySelector(`[${BADGE_ATTR}]`)?.remove();
    expect(clone.querySelector(`[${BADGE_ATTR}]`)).toBeNull();
    await controller.runOnce();
    expect(fetchCount).toBe(1);
    expect(clone.querySelector(`[${BADGE_ATTR}]`)).toBeTruthy();
    controller.destroy();
  });

  it('fetches each distinct itinerary once across the default card cap', async () => {
    const doc = loadDoc('synthetic_jfk_lax_collapsed_results.html');
    let fetchCount = 0;
    const controller = new OverlayController({
      document: doc,
      debounceMs: 0,
      onOpenSidePanel: () => undefined,
      fetchMatch: async () => {
        fetchCount += 1;
        return {
          offers: [baseOffer],
          comparisons: [
            {
              offer_id: 'o1',
              match: {
                verdict: 'POSSIBLE_MATCH',
                confidence: 0.6,
                explanation: 'route window',
                signals: [],
              },
            },
          ],
          notes: [],
          apiOffline: false,
        };
      },
    });
    await controller.runOnce();
    await controller.runOnce();
    expect(fetchCount).toBe(2);
    controller.destroy();
  });

  it('bounds remembered itineraries as a virtualized list scrolls', async () => {
    const clock = (i: number) => {
      const h24 = Math.floor(i / 60) % 24;
      const min = i % 60;
      const h = h24 % 12 === 0 ? 12 : h24 % 12;
      return `${h}:${String(min).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`;
    };
    const cards = Array.from({ length: 260 }, (_, i) => {
      const t = clock(i * 5);
      return `<li data-afo-flight-card aria-expanded="false">
        <div aria-label="Departure time: ${t}.">${t}</div>
        <div data-afo-arr-time aria-label="Arrival time: ${t}.">${t}</div>
        <div data-afo-airline aria-label="Airline Delta">Delta</div>
        <div data-afo-stops aria-label="Nonstop flight.">Nonstop</div>
        <div data-afo-price aria-label="${100 + i} US dollars">$${100 + i}</div>
      </li>`;
    }).join('');
    const doc = new DOMParser().parseFromString(
      `<!doctype html><html><body>
        <section data-afo-search role="search">
          <input data-afo-origin aria-label="Where from?" value="JFK" />
          <input data-afo-destination aria-label="Where to?" value="LAX" />
          <input data-afo-depart-date aria-label="Departure date" value="2026-09-16" />
        </section>
        <section data-afo-results><ul role="list">${cards}</ul></section>
      </body></html>`,
      'text/html',
    );

    let fetchCount = 0;
    const controller = new OverlayController({
      document: doc,
      debounceMs: 0,
      maxCards: 400,
      onOpenSidePanel: () => undefined,
      fetchMatch: async () => {
        fetchCount += 1;
        // Untimed offer so every card reaches the matcher rather than the window skip.
        return {
          offers: [baseOffer],
          comparisons: [
            {
              offer_id: 'o1',
              match: { verdict: 'NO_MATCH', confidence: 0, explanation: 'n/a', signals: [] },
            },
          ],
          notes: [],
          apiOffline: false,
        };
      },
    });

    await controller.runOnce();
    expect(fetchCount).toBeGreaterThan(200);
    expect(controller.cachedMatchCount).toBeLessThanOrEqual(200);
    controller.destroy();
  });

  it('badges outbound cards on round-trip pages without using round-trip cash for CPP', async () => {
    const doc = new DOMParser().parseFromString(
      `<!doctype html><html><body>
        <section data-afo-search role="search">
          <input data-afo-origin aria-label="Where from?" value="JFK" />
          <input data-afo-destination aria-label="Where to?" value="LAX" />
          <input data-afo-depart-date aria-label="Departure date" value="2026-09-16" />
          <input aria-label="Return" value="2026-09-20" />
        </section>
        <section data-afo-results><ul role="list">
          <li data-afo-flight-card aria-expanded="false">
            <div aria-label="Departure time: 8:00 AM.">8:00 AM</div>
            <div data-afo-arr-time aria-label="Arrival time: 11:00 AM.">11:00 AM</div>
            <div data-afo-airline aria-label="Airline Delta">Delta</div>
            <div data-afo-stops aria-label="Nonstop flight.">Nonstop</div>
            <div data-afo-price aria-label="479 US dollars">$479</div>
          </li>
        </ul></section>
      </body></html>`,
      'text/html',
    );
    const logged: string[] = [];
    let opened: { cashPrice: number | null; roundTrip?: boolean } | null = null;
    const controller = new OverlayController({
      document: doc,
      debounceMs: 0,
      onOpenSidePanel: (bundle) => {
        opened = { cashPrice: bundle.cashPrice, roundTrip: bundle.roundTrip };
      },
      log: (event) => logged.push(event),
      fetchMatch: async () => ({
        offers: [
          {
            ...baseOffer,
            segments: [
              {
                origin: 'JFK',
                destination: 'LAX',
                dep_local: '2026-09-16T08:00:00',
                arr_local: '2026-09-16T11:00:00',
                marketing_carrier: 'DL',
                operating_carrier: 'DL',
                flight_number: null,
              },
            ],
          },
        ],
        comparisons: [
          {
            offer_id: 'o1',
            match: {
              verdict: 'POSSIBLE_MATCH',
              confidence: 0.6,
              explanation: 'outbound window',
              signals: [],
            },
          },
        ],
        notes: [],
        apiOffline: false,
      }),
    });
    await controller.runOnce();
    expect(logged).toContain('round_trip_outbound_only');
    expect(logged).not.toContain('round_trip_skipped');
    const badge = doc.querySelector(`[${BADGE_ATTR}]`);
    expect(badge).toBeTruthy();
    (badge as HTMLElement).click();
    expect(opened).toEqual({ cashPrice: null, roundTrip: true });
    controller.destroy();
  });

  it('does not badge a collapsed card outside the offer departure window', async () => {
    const doc = loadDoc('synthetic_jfk_lax_collapsed_results.html');
    const controller = new OverlayController({
      document: doc,
      debounceMs: 0,
      maxCards: 1,
      onOpenSidePanel: () => undefined,
      fetchMatch: async () => ({
        offers: [
          {
            ...baseOffer,
            segments: [
              {
                origin: 'JFK',
                destination: 'LAX',
                dep_local: '2026-09-01T08:00:00',
                arr_local: '2026-09-01T14:15:00',
                marketing_carrier: 'AA',
                operating_carrier: 'AA',
                flight_number: null,
              },
            ],
          },
        ],
        comparisons: [
          {
            offer_id: 'o1',
            match: {
              verdict: 'POSSIBLE_MATCH',
              confidence: 0.6,
              explanation: 'should be gated client-side',
              signals: [],
            },
          },
        ],
        notes: [],
        apiOffline: false,
      }),
    });
    await controller.runOnce();
    expect(doc.querySelectorAll(`[${BADGE_ATTR}]`).length).toBe(0);
    controller.destroy();
  });

  it('does not badge a 6:00 AM nonstop against an 08:00 offer', async () => {
    const html = `<!doctype html><html><body>
      <input aria-label="Where from? JFK" value="JFK" />
      <input aria-label="Where to? LAX" value="LAX" />
      <input aria-label="Departure date" value="2026-09-16" />
      <ul role="list" aria-label="Flights">
        <li data-afo-flight-card>
          <div aria-label="From 179 US dollars. Nonstop flight with JetBlue. Leaves JFK at 6:00 AM and arrives LAX at 8:59 AM. Select flight."></div>
          <span aria-label="Departure time: 6:00 AM.">6:00 AM</span>
          <span aria-label="Arrival time: 8:59 AM.">8:59 AM</span>
          <div data-afo-airline aria-label="Airline JetBlue">JetBlue</div>
          <div data-afo-stops aria-label="Nonstop flight.">Nonstop</div>
          <div data-afo-price aria-label="179 US dollars">$179</div>
        </li>
      </ul>
    </body></html>`;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const controller = new OverlayController({
      document: doc,
      debounceMs: 0,
      maxCards: 1,
      onOpenSidePanel: () => undefined,
      fetchMatch: async () => ({
        offers: [
          {
            ...baseOffer,
            segments: [
              {
                origin: 'JFK',
                destination: 'LAX',
                dep_local: '2026-09-16T08:00:00',
                arr_local: '2026-09-16T14:15:00',
                marketing_carrier: 'AA',
                operating_carrier: 'AA',
                flight_number: null,
              },
            ],
          },
        ],
        comparisons: [
          {
            offer_id: 'o1',
            match: {
              verdict: 'POSSIBLE_MATCH',
              confidence: 0.6,
              explanation: 'API may have used arrival as dep',
              signals: [],
            },
          },
        ],
        notes: [],
        apiOffline: false,
      }),
    });
    await controller.runOnce();
    expect(doc.querySelectorAll(`[${BADGE_ATTR}]`).length).toBe(0);
    controller.destroy();
  });

  it('allows MATCHED badge only after EXPANDED_PARSED with flight number', async () => {
    const doc = loadDoc('synthetic_jfk_lax_expanded_results.html');
    const controller = new OverlayController({
      document: doc,
      debounceMs: 0,
      maxCards: 1,
      onOpenSidePanel: () => undefined,
      fetchMatch: async ({ phase, hostItinerary }) => {
        expect(phase).toBe('EXPANDED_PARSED');
        expect(hostItinerary.segments[0]?.flight_number).toBeTruthy();
        return {
          offers: [baseOffer],
          comparisons: [
            {
              offer_id: 'o1',
              match: {
                verdict: 'MATCHED',
                confidence: 0.95,
                explanation: 'flight_number exact',
                signals: [],
              },
            },
          ],
          notes: [],
          apiOffline: false,
        };
      },
    });

    await controller.runOnce();
    const badge = doc.querySelector(`[${BADGE_ATTR}]`);
    expect(badge?.textContent ?? '').toMatch(/pts via/);
    expect(badge?.textContent ?? '').not.toMatch(/· est\./);
    expect(badge?.getAttribute('title') ?? '').toMatch(/MATCHED/);
    controller.destroy();
  });

  it('renders nothing on NO_MATCH and when API offline', async () => {
    const doc = loadDoc('synthetic_jfk_lax_collapsed_results.html');
    const noMatch = new OverlayController({
      document: doc,
      debounceMs: 0,
      maxCards: 1,
      onOpenSidePanel: () => undefined,
      fetchMatch: async () => ({
        offers: [baseOffer],
        comparisons: [
          {
            offer_id: 'o1',
            match: { verdict: 'NO_MATCH', confidence: 0, explanation: 'no', signals: ['x'] },
          },
        ],
        notes: [],
        apiOffline: false,
      }),
    });
    await noMatch.runOnce();
    expect(doc.querySelectorAll(`[${BADGE_ATTR}]`).length).toBe(0);
    noMatch.destroy();

    const offline = new OverlayController({
      document: doc,
      debounceMs: 0,
      maxCards: 1,
      onOpenSidePanel: () => undefined,
      fetchMatch: async () => ({
        offers: [],
        comparisons: [],
        notes: [],
        apiOffline: true,
      }),
    });
    await offline.runOnce();
    expect(doc.querySelectorAll(`[${BADGE_ATTR}]`).length).toBe(0);
    expect(document.getElementById('afo-api-offline')).toBeTruthy();
    offline.destroy();
  });

  it('renders nothing on EXTRACTION_FAILURE fixture', async () => {
    const doc = loadDoc('synthetic_known_results_broken.html');
    const controller = new OverlayController({
      document: doc,
      debounceMs: 0,
      maxCards: 1,
      onOpenSidePanel: () => undefined,
      fetchMatch: async () => {
        throw new Error('should not be called');
      },
    });
    const parsed = await controller.runOnce();
    expect(parsed.status).toBe('EXTRACTION_FAILURE');
    expect(doc.querySelectorAll(`[${BADGE_ATTR}]`).length).toBe(0);
    controller.destroy();
  });
});
