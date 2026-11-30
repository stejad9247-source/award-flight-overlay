/**
 * MV3 service worker — API proxy (loopback only), side panel selection, diagnostics.
 */

import { DEFAULT_API_BASE, assertLocalApiBase } from '@afo/config';
import type {
  AwardOffer,
  CreateSearchRequest,
  MatchCompareResponse,
  SearchResponse,
  SearchResultsResponse,
} from '@afo/contracts';
import type {
  ExtensionMessage,
  ExtensionResponse,
  FlexibleDateResult,
  OverlayMatchBundle,
  Watch,
  WatchEvaluation,
  WatchEvaluationList,
} from './overlay/messages';

const API_BASE = assertLocalApiBase(DEFAULT_API_BASE);
const SELECTION_KEY = 'afo.sidepanel.selection';
const SEARCH_CACHE_TTL_MS = 60_000;

const searchCache = new Map<string, { expires: number; offers: AwardOffer[]; notes: string[] }>();
const matchCache = new Map<
  string,
  { expires: number; comparisons: MatchCompareResponse['results'] }
>();

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }
});

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

async function searchAndMatch(msg: Extract<ExtensionMessage, { type: 'afo.api.searchAndMatch' }>) {
  const depDate = msg.departureDate.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? msg.departureDate;
  const body: CreateSearchRequest = {
    origin: msg.origin,
    destination: msg.destination,
    departure_date: depDate,
    trip_type: 'one_way',
    passenger_count: msg.hostItinerary.passenger_count ?? 1,
    cabin: msg.cabin ?? msg.hostItinerary.cabin ?? 'economy',
  };

  const cacheKey = [
    body.origin,
    body.destination,
    body.departure_date,
    body.cabin,
    String(body.passenger_count),
  ].join('|');
  const cachedSearch = searchCache.get(cacheKey);
  let offers: AwardOffer[] = [];
  let searchNotes: string[] = [];
  if (cachedSearch && cachedSearch.expires > Date.now()) {
    offers = cachedSearch.offers;
    searchNotes = cachedSearch.notes;
  } else {
    const search = await apiFetch<SearchResponse>('/v1/searches', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    const results = await apiFetch<SearchResultsResponse>(
      `/v1/searches/${search.search_id}/results`,
    );
    offers = results.offers ?? [];
    searchNotes = results.notes ?? [];
    searchCache.set(cacheKey, {
      expires: Date.now() + SEARCH_CACHE_TTL_MS,
      offers,
      notes: searchNotes,
    });
  }

  const matchKey = [
    cacheKey,
    msg.phase,
    msg.hostItinerary.segments[0]?.dep_local ?? '',
    msg.hostItinerary.segments[0]?.origin ?? '',
    msg.hostItinerary.segments.at(-1)?.destination ?? '',
    msg.hostItinerary.segments[0]?.marketing_carrier ?? '',
    msg.hostItinerary.segments[0]?.flight_number ?? '',
    String(msg.hostItinerary.segments.length),
  ].join('|');
  const cachedMatch = matchCache.get(matchKey);
  let comparisons: MatchCompareResponse['results'];
  if (cachedMatch && cachedMatch.expires > Date.now()) {
    comparisons = cachedMatch.comparisons;
  } else {
    const compare = await apiFetch<MatchCompareResponse>('/v1/matches', {
      method: 'POST',
      body: JSON.stringify({
        host_itinerary: msg.hostItinerary,
        offers,
        cabin_flexible: false,
      }),
    });
    comparisons = compare.results;
    matchCache.set(matchKey, {
      expires: Date.now() + SEARCH_CACHE_TTL_MS,
      comparisons,
    });
  }

  return {
    offers,
    comparisons,
    notes: [...searchNotes],
  };
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  const respond = (payload: ExtensionResponse) => {
    sendResponse(payload);
  };

  if (message?.type === 'ping') {
    respond({ ok: true, phase: 3, shell: false });
    return true;
  }

  if (message?.type === 'afo.api.health') {
    void (async () => {
      try {
        await apiFetch('/health');
        respond({ ok: true, healthy: true });
      } catch {
        respond({ ok: true, healthy: false });
      }
    })();
    return true;
  }

  if (message?.type === 'afo.api.flexibleDates') {
    void (async () => {
      try {
        const flexibleDates = await apiFetch<FlexibleDateResult>('/v1/searches/flexible-dates', {
          method: 'POST',
          body: JSON.stringify({
            origin: message.origin,
            destination: message.destination,
            start_date: message.startDate,
            end_date: message.endDate,
            cabin: message.cabin ?? 'economy',
          }),
        });
        respond({ ok: true, flexibleDates });
      } catch (err) {
        respond({
          ok: false,
          error: err instanceof Error ? err.message : 'flexible date search failed',
          apiOffline: true,
        });
      }
    })();
    return true;
  }

  if (message?.type === 'afo.api.watch.create') {
    void (async () => {
      try {
        const watch = await apiFetch<Watch>('/v1/watches', {
          method: 'POST',
          body: JSON.stringify(message.watch),
        });
        respond({ ok: true, watch });
      } catch (err) {
        respond({
          ok: false,
          error: err instanceof Error ? err.message : 'watch create failed',
          apiOffline: true,
        });
      }
    })();
    return true;
  }

  if (message?.type === 'afo.api.watch.list') {
    void (async () => {
      try {
        const body = await apiFetch<{ watches: Watch[] }>('/v1/watches');
        respond({ ok: true, watches: body.watches });
      } catch (err) {
        respond({
          ok: false,
          error: err instanceof Error ? err.message : 'watch list failed',
          apiOffline: true,
        });
      }
    })();
    return true;
  }

  if (message?.type === 'afo.api.watch.check') {
    void (async () => {
      try {
        if (message.watchId) {
          const evaluation = await apiFetch<WatchEvaluation>(
            `/v1/watches/${message.watchId}/check`,
            { method: 'POST' },
          );
          respond({ ok: true, evaluation });
          return;
        }
        const evaluations = await apiFetch<WatchEvaluationList>('/v1/watches/check', {
          method: 'POST',
        });
        respond({ ok: true, evaluations });
      } catch (err) {
        respond({
          ok: false,
          error: err instanceof Error ? err.message : 'watch check failed',
          apiOffline: true,
        });
      }
    })();
    return true;
  }

  if (message?.type === 'afo.api.watch.delete') {
    void (async () => {
      try {
        await apiFetch<{ watches: Watch[] }>(`/v1/watches/${message.watchId}`, {
          method: 'DELETE',
        });
        respond({ ok: true, deleted: true });
      } catch (err) {
        respond({
          ok: false,
          error: err instanceof Error ? err.message : 'watch delete failed',
          apiOffline: true,
        });
      }
    })();
    return true;
  }

  if (message?.type === 'afo.api.log') {
    void (async () => {
      try {
        await apiFetch('/v1/client-logs', {
          method: 'POST',
          body: JSON.stringify({
            event: message.event,
            details: message.details ?? {},
            source: 'extension',
            url: sender.tab?.url ?? null,
          }),
        });
        respond({ ok: true, logged: true });
      } catch {
        console.info('[afo]', message.event, message.details);
        respond({ ok: true, logged: false });
      }
    })();
    return true;
  }

  if (message?.type === 'afo.api.searchAndMatch') {
    void (async () => {
      try {
        const data = await searchAndMatch(message);
        const bundle: OverlayMatchBundle = {
          cardId: message.cardId,
          phase: message.phase,
          hostItinerary: message.hostItinerary,
          cashPrice: null,
          cashCurrency: null,
          offers: data.offers as AwardOffer[],
          comparisons: data.comparisons,
          best: null,
          displayVerdict: null,
          apiOffline: false,
          notes: data.notes,
        };
        respond({ ok: true, bundle });
      } catch (err) {
        respond({
          ok: false,
          error: err instanceof Error ? err.message : 'match failed',
          apiOffline: true,
        });
      }
    })();
    return true;
  }

  if (message?.type === 'afo.sidepanel.open') {
    void (async () => {
      try {
        await chrome.storage.session.set({ [SELECTION_KEY]: message.bundle });
        const tabId = sender.tab?.id;
        if (tabId != null && chrome.sidePanel?.open) {
          await chrome.sidePanel.open({ tabId });
        }
        respond({ ok: true, opened: true });
      } catch (err) {
        respond({
          ok: false,
          error: err instanceof Error ? err.message : 'side panel open failed',
        });
      }
    })();
    return true;
  }

  if (message?.type === 'afo.sidepanel.getSelection') {
    void (async () => {
      const stored = await chrome.storage.session.get(SELECTION_KEY);
      respond({ ok: true, selection: (stored[SELECTION_KEY] as OverlayMatchBundle) ?? null });
    })();
    return true;
  }

  return false;
});
