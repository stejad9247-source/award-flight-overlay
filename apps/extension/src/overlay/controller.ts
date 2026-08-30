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
import {
  BADGE_ATTR,
  isRelevantHostMutation,
  renderBadge,
  removeBadge,
  setApiOfflineIndicator,
} from './badge';
import {
  classifyCardPhase,
  itineraryFingerprint,
  isRoundTripPage,
  offerPlausibleForHost,
  timesWithinCollapsedWindow,
  cardDepartureClock,
  applyHostDepartureClock,
  firstOfferDeparture,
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
  /** Cap cards processed per pass. Default 12 so long GF lists do not stampede the API. */
  maxCards?: number;
}

interface TrackedCard {
  el: Element;
  fingerprint: string;
  phase: CardParsePhase;
  cardId: string;
}

interface CachedMatch {
  cardId: string;
  phase: CardParsePhase;
  key: string;
  apiOffline: boolean;
  hostItinerary: NormalizedItinerary;
  cashPrice: number | null;
  cashCurrency: string | null;
  roundTrip: boolean;
  offers: AwardOffer[];
  comparisons: OverlayMatchBundle['comparisons'];
  notes: string[];
}

/**
 * Cap on remembered itineraries. A virtualized GF list recycles rows as the user
 * scrolls and each distinct itinerary adds an entry, so an unbounded map grows
 * for as long as the tab lives.
 */
const MATCH_CACHE_MAX = 200;

let idSeq = 0;
function nextId(): string {
  idSeq += 1;
  return `afo-card-${idSeq}`;
}

function isLikelyVisible(el: Element): boolean {
  const win = el.ownerDocument.defaultView;
  if (!win) return true;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  return r.bottom > 0 && r.top < win.innerHeight && r.right > 0 && r.left < win.innerWidth;
}

export class OverlayController {
  private readonly doc: Document;
  private readonly fetchMatch: MatchFetcher;
  private readonly onOpenSidePanel: (bundle: OverlayMatchBundle) => void;
  private readonly log: LogFn;
  private readonly debounceMs: number;
  private readonly maxCards: number;
  private observer: MutationObserver | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private onScroll: (() => void) | null = null;
  private tracked = new WeakMap<Element, TrackedCard>();
  private cardIds = new WeakMap<Element, string>();
  private matchCache = new Map<string, CachedMatch>();
  private offersCache: AwardOffer[] | null = null;
  private destroyed = false;
  private roundTripNoted = false;
  private inFlight = false;
  private pendingReschedule = false;

  constructor(opts: OverlayControllerOptions) {
    this.doc = opts.document;
    this.fetchMatch = opts.fetchMatch;
    this.onOpenSidePanel = opts.onOpenSidePanel;
    this.log = opts.log ?? (() => undefined);
    this.debounceMs = opts.debounceMs ?? 250;
    this.maxCards = opts.maxCards ?? 12;
  }

  start(): void {
    this.schedule();
    this.observer = new MutationObserver((mutations) => {
      if (!mutations.some(isRelevantHostMutation)) return;
      this.schedule();
    });
    this.observer.observe(this.doc.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-expanded'],
    });
    this.onScroll = () => this.schedule();
    this.doc.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
  }

  destroy(): void {
    this.destroyed = true;
    this.pendingReschedule = false;
    if (this.timer) clearTimeout(this.timer);
    this.observer?.disconnect();
    this.observer = null;
    if (this.onScroll) {
      this.doc.removeEventListener('scroll', this.onScroll, true);
      this.onScroll = null;
    }
    setApiOfflineIndicator(false);
  }

  /** Test/harness: run one parse+badge pass immediately. */
  async runOnce(): Promise<ParseGoogleFlightsResult> {
    return this.process();
  }

  /** Number of remembered itineraries. Exposed so tests can assert the cap holds. */
  get cachedMatchCount(): number {
    return this.matchCache.size;
  }

  /** Re-insert on read so scrolled-away rows are evicted before on-screen ones. */
  private readCachedMatch(key: string): CachedMatch | undefined {
    const hit = this.matchCache.get(key);
    if (!hit) return undefined;
    this.matchCache.delete(key);
    this.matchCache.set(key, hit);
    return hit;
  }

  private writeCachedMatch(key: string, value: CachedMatch): void {
    this.matchCache.delete(key);
    this.matchCache.set(key, value);
    while (this.matchCache.size > MATCH_CACHE_MAX) {
      const oldest = this.matchCache.keys().next();
      if (oldest.done) break;
      this.matchCache.delete(oldest.value);
    }
  }

  private schedule(): void {
    if (this.destroyed) return;
    if (this.inFlight) {
      this.pendingReschedule = true;
      return;
    }
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.runProcess();
    }, this.debounceMs);
  }

  private async runProcess(): Promise<ParseGoogleFlightsResult | void> {
    if (this.destroyed) return;
    if (this.inFlight) {
      this.pendingReschedule = true;
      return;
    }
    this.inFlight = true;
    try {
      return await this.process();
    } finally {
      this.inFlight = false;
      if (this.pendingReschedule && !this.destroyed) {
        this.pendingReschedule = false;
        this.schedule();
      }
    }
  }

  private async process(): Promise<ParseGoogleFlightsResult> {
    const parsed = parseGoogleFlightsDocument(this.doc, { expectResults: true });

    if (parsed.status === 'EXTRACTION_FAILURE') {
      this.log('EXTRACTION_FAILURE', { message: parsed.message });
      return parsed;
    }

    const roundTrip = isRoundTripPage(this.doc);
    if (roundTrip && !this.roundTripNoted) {
      this.roundTripNoted = true;
      this.log('round_trip_outbound_only', {
        message:
          'Round-trip page: matching the outbound date only. Cash is a round-trip total and is not used for CPP.',
        returnDate: parsed.search.returnDate.value,
      });
    }

    const origin = String(parsed.search.origin.value ?? '');
    const destination = String(parsed.search.destination.value ?? '');
    const departureDate = String(parsed.search.departureDate.value ?? '');

    const nCards = Math.min(parsed.cardElements.length, parsed.itineraries.length);
    const visibleIdx: number[] = [];
    for (let i = 0; i < nCards; i++) {
      if (isLikelyVisible(parsed.cardElements[i])) visibleIdx.push(i);
    }
    const idxs = (visibleIdx.length ? visibleIdx : [...Array(nCards).keys()]).slice(
      0,
      this.maxCards,
    );
    for (const i of idxs) {
      const el = parsed.cardElements[i];
      const extracted = parsed.itineraries[i];
      await this.syncCard(el, extracted, parsed, origin, destination, departureDate, roundTrip);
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
    roundTrip: boolean,
  ): Promise<void> {
    const phase = classifyCardPhase(extracted);
    const fp = itineraryFingerprint(extracted, phase, el);
    const prev = this.tracked.get(el);
    if (prev && prev.fingerprint === fp && prev.phase === phase) {
      if (!el.querySelector(`[${BADGE_ATTR}]`)) {
        const keep = this.readCachedMatch(fp);
        if (keep) this.applyCachedMatch(el, extracted, keep);
      }
      return;
    }

    const cached = this.readCachedMatch(fp);
    if (cached && !cached.apiOffline) {
      this.applyCachedMatch(el, extracted, cached);
      return;
    }

    let cardId = this.cardIds.get(el) ?? cached?.cardId;
    if (!cardId) {
      cardId = nextId();
    }
    this.cardIds.set(el, cardId);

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
    applyHostDepartureClock(hostItinerary, cardDepartureClock(extracted, el));

    if (this.offersCache && !offerPlausibleForHost(hostItinerary, this.offersCache)) {
      const skipped: CachedMatch = {
        cardId,
        phase,
        key: fp,
        apiOffline: false,
        hostItinerary,
        cashPrice: roundTrip ? null : extracted.price.value,
        cashCurrency: extracted.currency.value,
        roundTrip,
        offers: this.offersCache,
        comparisons: [],
        notes: ['skipped: outside stop/time window of cached offers'],
      };
      this.writeCachedMatch(fp, skipped);
      this.applyCachedMatch(el, extracted, skipped);
      return;
    }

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

    const cachedMatch: CachedMatch = {
      cardId,
      phase,
      key: fp,
      apiOffline,
      hostItinerary,
      cashPrice: roundTrip ? null : extracted.price.value,
      cashCurrency: extracted.currency.value,
      roundTrip,
      offers,
      comparisons,
      notes,
    };
    if (!apiOffline) {
      this.writeCachedMatch(fp, cachedMatch);
      if (offers.some((o) => (o.segments?.length ?? 0) > 0)) {
        this.offersCache = offers;
      }
    }
    this.applyCachedMatch(el, extracted, cachedMatch);
  }

  private applyCachedMatch(el: Element, extracted: ExtractedFlightCard, cached: CachedMatch): void {
    this.cardIds.set(el, cached.cardId);
    this.tracked.set(el, {
      el,
      fingerprint: cached.key,
      phase: cached.phase,
      cardId: cached.cardId,
    });

    setApiOfflineIndicator(cached.apiOffline);
    if (cached.apiOffline) {
      removeBadge(el);
      return;
    }

    const bestPick = pickBestOffer(cached.comparisons, cached.offers, cached.phase);
    if (!bestPick) {
      removeBadge(el);
      return;
    }

    const offer = cached.offers.find((o) => o.offer_id === bestPick.offerId);
    const match = cached.comparisons.find((c) => c.offer_id === bestPick.offerId)?.match;
    if (!offer || !match) {
      removeBadge(el);
      return;
    }

    const cardClock = cardDepartureClock(extracted, el);
    const offerDep = firstOfferDeparture([offer, ...cached.offers]);
    if (bestPick.verdict === 'POSSIBLE_MATCH' && !timesWithinCollapsedWindow(cardClock, offerDep)) {
      removeBadge(el);
      return;
    }

    const bundle: OverlayMatchBundle = {
      cardId: cached.cardId,
      phase: cached.phase,
      hostItinerary: cached.hostItinerary,
      cashPrice: cached.roundTrip ? null : extracted.price.value,
      cashCurrency: extracted.currency.value,
      roundTrip: cached.roundTrip,
      offers: cached.offers,
      comparisons: cached.comparisons,
      best: { offer, match },
      displayVerdict: bestPick.verdict,
      apiOffline: false,
      notes: cached.notes,
    };

    renderBadge(el, {
      cardId: cached.cardId,
      phase: cached.phase,
      verdict: bestPick.verdict,
      offer,
      match,
      hostClock: cardClock,
      onOpen: () => this.onOpenSidePanel(bundle),
    });
  }
}
