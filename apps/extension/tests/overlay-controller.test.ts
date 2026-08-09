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
    const controller = new OverlayController({
      document: doc,
      debounceMs: 0,
      maxCards: 1,
      onOpenSidePanel: () => undefined,
      fetchMatch: async ({ phase }) => {
        expect(phase).toBe('COLLAPSED_PARSED');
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

    const parsed = await controller.runOnce();
    expect(parsed.status).toBe('ok');
    const badge = doc.querySelector(`[${BADGE_ATTR}]`);
    expect(badge).toBeTruthy();
    expect(badge?.textContent ?? '').toMatch(/est\./i);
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
