/**
 * Overlay orchestration used by the content script and Playwright harness.
 * Never manipulates the host page beyond appending our own badge nodes.
 */

import type { AwardOffer, MatchCompareResponse, NormalizedItinerary } from '@afo/contracts';
import {
  parseGoogleFlightsDocument,
  toHostItineraryPayload,
  type ExtractedFlightCard,
  type ParseGoogleFlightsResult,
} from '../parsing';
import { renderBadge, removeBadge, setApiOfflineIndicator } from './badge';
import {
  classifyCardPhase,
  contentFingerprint,
  isRoundTripPage,
  pickBestOffer,
} from './card-state';
import type { CardParsePhase, OverlayMatchBundle } from './messages';

export type MatchFetcher = (args: {
  cardId: string;
  hostItinerary: NormalizedItinerary;
  phase: CardParsePhase;
  origin: string;
  destination: string;
  departureDate: string;
}) => Promise<{
  offers: AwardOffer[];
  comparisons: MatchCompareResponse['results'];
  notes: string[];
  apiOffline: boolean;
}>;

export type LogFn = (event: string, details?: Record<string, unknown>) => void;

export interface OverlayControllerOptions {
  document: Document;
  fetchMatch: MatchFetcher;
  onOpenSidePanel: (bundle: OverlayMatchBundle) => void;
  log?: LogFn;
  debounceMs?: number;
  /** Cap cards processed per pass (tests / perf). */
  maxCards?: number;
}

interface TrackedCard {
  el: Element;
  fingerprint: string;
  phase: CardParsePhase;
  cardId: string;
}

let idSeq = 0;
function nextId(): string {
  idSeq += 1;
  return `afo-card-${idSeq}`;
}

export class OverlayController {
  private readonly doc: Document;
  private readonly fetchMatch: MatchFetcher;
  private readonly onOpenSidePanel: (bundle: OverlayMatchBundle) => void;
  private readonly log: LogFn;
  private readonly debounceMs: number;
  private readonly maxCards: number | null;
  private observer: MutationObserver | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private tracked = new WeakMap<Element, TrackedCard>();
  private cardIds = new WeakMap<Element, string>();
  private destroyed = false;
  private roundTripSkipped = false;

  constructor(opts: OverlayControllerOptions) {
    this.doc = opts.document;
    this.fetchMatch = opts.fetchMatch;
    this.onOpenSidePanel = opts.onOpenSidePanel;
    this.log = opts.log ?? (() => undefined);
    this.debounceMs = opts.debounceMs ?? 250;
    this.maxCards = opts.maxCards ?? null;
  }

  start(): void {
    this.schedule();
    this.observer = new MutationObserver(() => this.schedule());
    this.observer.observe(this.doc.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-expanded', 'aria-label', 'class'],
    });
  }

  destroy(): void {
    this.destroyed = true;
    if (this.timer) clearTimeout(this.timer);
    this.observer?.disconnect();
    this.observer = null;
    setApiOfflineIndicator(false);
  }

  /** Test/harness: run one parse+badge pass immediately. */
  async runOnce(): Promise<ParseGoogleFlightsResult> {
    return this.process();
  }

  private schedule(): void {
    if (this.destroyed) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.process();
    }, this.debounceMs);
  }

  private async process(): Promise<ParseGoogleFlightsResult> {
    const parsed = parseGoogleFlightsDocument(this.doc, { expectResults: true });

    if (isRoundTripPage(this.doc)) {
      if (!this.roundTripSkipped) {
        this.roundTripSkipped = true;
        this.log('round_trip_skipped', {
          message: 'Round-trip results not supported in P3-T1; overlay idle',
        });
      }
      return parsed;
    }

    if (parsed.status === 'EXTRACTION_FAILURE') {
      this.log('EXTRACTION_FAILURE', { message: parsed.message });
      return parsed;
    }

    const origin = String(parsed.search.origin.value ?? '');
    const destination = String(parsed.search.destination.value ?? '');
    const departureDate = String(parsed.search.departureDate.value ?? '');

    const n = Math.min(
      parsed.cardElements.length,
      parsed.itineraries.length,
      this.maxCards ?? Number.POSITIVE_INFINITY,
    );
    for (let i = 0; i < n; i++) {
      const el = parsed.cardElements[i];
      const extracted = parsed.itineraries[i];
      await this.syncCard(el, extracted, parsed, origin, destination, departureDate);
    }

    return parsed;
  }

  private async syncCard(
    el: Element,
    extracted: ExtractedFlightCard,
    parsed: ParseGoogleFlightsResult,
    origin: string,
    destination: string,
    departureDate: string,
  ): Promise<void> {
    const fp = contentFingerprint(el);
    const prev = this.tracked.get(el);
    let cardId = this.cardIds.get(el);
    if (!cardId) {
      cardId = nextId();
      this.cardIds.set(el, cardId);
    }

    const phase = classifyCardPhase(extracted);
    if (prev && prev.fingerprint === fp && prev.phase === phase) {
      return;
    }

    const hostRaw = toHostItineraryPayload(
      {
        ...parsed,
        itineraries: [extracted],
      },
      0,
    );
    if (!hostRaw) {
      removeBadge(el);
      return;
    }

    // Enforce collapsed posture: strip flight numbers when not EXPANDED_PARSED
    if (phase !== 'EXPANDED_PARSED') {
      for (const seg of hostRaw.segments as Array<Record<string, unknown>>) {
        seg.flight_number = null;
      }
    }

    const hostItinerary = hostRaw as unknown as NormalizedItinerary;

    let apiOffline = false;
    let offers: AwardOffer[] = [];
    let comparisons: OverlayMatchBundle['comparisons'] = [];
    let notes: string[] = [];

    try {
      const res = await this.fetchMatch({
        cardId,
        hostItinerary,
        phase,
        origin: origin.length === 3 ? origin : String(hostItinerary.segments[0]?.origin ?? origin),
        destination:
          destination.length === 3
            ? destination
            : String(hostItinerary.segments.at(-1)?.destination ?? destination),
        departureDate,
      });
      apiOffline = res.apiOffline;
      offers = res.offers;
      comparisons = res.comparisons;
      notes = res.notes;
    } catch {
      apiOffline = true;
    }

    setApiOfflineIndicator(apiOffline);
    if (apiOffline) {
      removeBadge(el);
      this.tracked.set(el, { el, fingerprint: fp, phase, cardId });
      return;
    }

    const bestPick = pickBestOffer(comparisons, offers, phase);
    if (!bestPick) {
      removeBadge(el);
      this.tracked.set(el, { el, fingerprint: fp, phase, cardId });
      return;
    }

    const offer = offers.find((o) => o.offer_id === bestPick.offerId);
    const match = comparisons.find((c) => c.offer_id === bestPick.offerId)?.match;
    if (!offer || !match) {
      removeBadge(el);
      return;
    }

    const bundle: OverlayMatchBundle = {
      cardId,
      phase,
      hostItinerary,
      cashPrice: extracted.price.value,
      cashCurrency: extracted.currency.value,
      offers,
      comparisons,
      best: { offer, match },
      displayVerdict: bestPick.verdict,
      apiOffline: false,
      notes,
    };

    renderBadge(el, {
      cardId,
      phase,
      verdict: bestPick.verdict,
      offer,
      match,
      onOpen: () => this.onOpenSidePanel(bundle),
    });

    this.tracked.set(el, { el, fingerprint: fp, phase, cardId });
  }
}
