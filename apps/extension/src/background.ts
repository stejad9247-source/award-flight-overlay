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
import type { ExtensionMessage, ExtensionResponse, OverlayMatchBundle } from './overlay/messages';

const API_BASE = assertLocalApiBase(DEFAULT_API_BASE);
const SELECTION_KEY = 'afo.sidepanel.selection';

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

  const search = await apiFetch<SearchResponse>('/v1/searches', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const results = await apiFetch<SearchResultsResponse>(`/v1/searches/${search.search_id}/results`);
  const offers = results.offers ?? [];

  const compare = await apiFetch<MatchCompareResponse>('/v1/matches', {
    method: 'POST',
    body: JSON.stringify({
      host_itinerary: msg.hostItinerary,
      offers,
      cabin_flexible: false,
    }),
  });

  return {
    offers,
    comparisons: compare.results,
    notes: [...(results.notes ?? []), ...(compare.notes ?? [])],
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
