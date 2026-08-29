/**
 * Google Flights content script — observe, parse, badge. Never manipulates host UI.
 */

import { OverlayController } from '../overlay/controller';
import type { ExtensionMessage, ExtensionResponse, OverlayMatchBundle } from '../overlay/messages';

function send<T extends ExtensionResponse>(msg: ExtensionMessage): Promise<T> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (res: T) => {
      const err = chrome.runtime.lastError?.message;
      if (err) {
        resolve({ ok: false, error: err, apiOffline: true } as T);
        return;
      }
      resolve(res);
    });
  });
}

const controller = new OverlayController({
  document,
  debounceMs: 500,
  log: (event, details) => {
    void send({ type: 'afo.api.log', event, details });
  },
  fetchMatch: async (args) => {
    const res = await send<ExtensionResponse>({
      type: 'afo.api.searchAndMatch',
      cardId: args.cardId,
      hostItinerary: args.hostItinerary,
      phase: args.phase,
      origin: args.origin,
      destination: args.destination,
      departureDate: args.departureDate,
    });
    if (!res.ok) {
      return {
        offers: [],
        comparisons: [],
        notes: [res.error],
        apiOffline: Boolean(res.apiOffline),
      };
    }
    if (!('bundle' in res)) {
      return { offers: [], comparisons: [], notes: ['bad response'], apiOffline: true };
    }
    return {
      offers: res.bundle.offers,
      comparisons: res.bundle.comparisons,
      notes: res.bundle.notes,
      apiOffline: false,
    };
  },
  onOpenSidePanel: (bundle: OverlayMatchBundle) => {
    void send({ type: 'afo.sidepanel.open', bundle });
  },
});

controller.start();

window.addEventListener('pagehide', () => controller.destroy(), { once: true });
