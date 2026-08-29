/**
 * Compact non-invasive badge DOM (ADR-004 / ADR-008).
 * MATCHED never shown without expanded flight-number posture.
 */

import type { AwardOffer, MatchResult } from '@afo/contracts';
import type { CardParsePhase } from './messages';

export const BADGE_ATTR = 'data-afo-badge';
export const BADGE_ROOT_CLASS = 'afo-badge-root';
export const API_OFFLINE_ID = 'afo-api-offline';

export function isAfoOverlayNode(node: Node | null): boolean {
  if (!node) return false;
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  if (!el) return false;
  if (el.id === API_OFFLINE_ID || el.hasAttribute(BADGE_ATTR)) return true;
  return Boolean(el.closest?.(`#${API_OFFLINE_ID}, [${BADGE_ATTR}]`));
}

/** True when a mutation is only our badge / offline chip (ignore for re-parse). */
export function isSelfMutation(m: MutationRecord): boolean {
  const added = [...m.addedNodes];
  const removed = [...m.removedNodes];
  // Host/other extensions deleting our chip must not be ignored — we re-attach.
  if (removed.some((n) => isAfoOverlayNode(n)) && !added.some((n) => isAfoOverlayNode(n))) {
    return false;
  }
  if (isAfoOverlayNode(m.target)) return true;
  const extras = [...added, ...removed];
  if (extras.length === 0) return false;
  return extras.every((n) => isAfoOverlayNode(n));
}

/** Host changes that can affect parse/match. Ignore class/aria-label/characterData chatter. */
export function isRelevantHostMutation(m: MutationRecord): boolean {
  if (isSelfMutation(m)) return false;
  if (m.type === 'attributes') return m.attributeName === 'aria-expanded';
  if (m.type !== 'childList') return false;
  return [...m.addedNodes, ...m.removedNodes].some((n) => {
    if (n.nodeType !== Node.ELEMENT_NODE) return false;
    const el = n as Element;
    if (el.tagName === 'LI' || el.getAttribute('role') === 'listitem') return true;
    if (isAfoOverlayNode(el)) return true;
    return Boolean(el.querySelector?.('[aria-label^="From "]'));
  });
}

function formatPoints(points: number): string {
  if (points >= 1000) {
    const k = points / 1000;
    return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(points);
}

function programLabel(program: string): string {
  const map: Record<string, string> = {
    aa_aadvantage: 'AAdvantage',
    air_canada_aeroplan: 'Aeroplan',
    delta_skymiles: 'SkyMiles',
    united_mileageplus: 'MileagePlus',
    flying_blue: 'Flying Blue',
  };
  return map[program] ?? program.replace(/_/g, ' ');
}

export function removeBadge(cardEl: Element): void {
  cardEl.querySelector(`[${BADGE_ATTR}]`)?.remove();
}

export function renderBadge(
  cardEl: Element,
  opts: {
    cardId: string;
    phase: CardParsePhase;
    verdict: 'MATCHED' | 'POSSIBLE_MATCH';
    offer: AwardOffer;
    match: MatchResult;
    hostClock?: string | null;
    onOpen: () => void;
  },
): HTMLElement {
  removeBadge(cardEl);
  const doc = cardEl.ownerDocument;
  const el = doc.createElement('button');
  el.type = 'button';
  el.setAttribute(BADGE_ATTR, opts.cardId);
  if (opts.hostClock) el.setAttribute('data-afo-dep', opts.hostClock);
  el.className = BADGE_ROOT_CLASS;
  el.style.cssText = [
    'display:inline-flex',
    'align-items:center',
    'gap:6px',
    'margin:4px 0 0',
    'padding:4px 8px',
    'border-radius:4px',
    'border:1px solid #c5c5c5',
    'background:#f8f6f1',
    'color:#1c1c1c',
    'font:12px/1.3 Segoe UI, system-ui, sans-serif',
    'cursor:pointer',
    'max-width:100%',
    'box-sizing:border-box',
    'text-align:left',
    'position:relative',
    'z-index:2',
    // Own line inside the card; never a new column in the host row flex.
    'flex:1 0 100%',
  ].join(';');

  const pts = formatPoints(opts.offer.points);
  const prog = programLabel(opts.offer.program);
  const observed = opts.offer.observed_at
    ? new Date(opts.offer.observed_at).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  // Name the host departure the chip was matched against; a chip sitting at the
  // bottom of a card is otherwise easy to read as belonging to the next row.
  const forFlight = opts.hostClock ? `${opts.hostClock} · ` : '';

  if (opts.verdict === 'MATCHED' && opts.phase === 'EXPANDED_PARSED') {
    el.textContent = `${forFlight}${pts} pts via ${prog}`;
    el.title = `MATCHED (estimated inventory)${observed ? ` · offer observed ${observed}` : ''} — ${opts.match.explanation}`;
    el.style.borderColor = '#2f6f4e';
    el.style.background = '#eef6f1';
  } else {
    // Collapsed / POSSIBLE_MATCH posture — never MATCHED styling.
    // Do not show offer observed_at on the chip; it reads as the host flight time.
    el.textContent = `${forFlight}~${pts} pts via ${prog} · est.`;
    el.title = `POSSIBLE_MATCH (estimated)${observed ? ` · offer observed ${observed}` : ''} — ${opts.match.explanation}`;
    el.dataset.afoVerdict = 'POSSIBLE_MATCH';
  }

  el.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    opts.onOpen();
  });

  // Card root only. Nesting inside a host cell clips the chip and truncates GF text.
  cardEl.appendChild(el);
  return el;
}

export function setApiOfflineIndicator(offline: boolean): void {
  let el = document.getElementById(API_OFFLINE_ID);
  if (!offline) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = API_OFFLINE_ID;
    el.style.cssText = [
      'position:fixed',
      'bottom:12px',
      'right:12px',
      'z-index:2147483646',
      'padding:8px 10px',
      'border-radius:4px',
      'background:#2b2b2b',
      'color:#f5f5f5',
      'font:12px Segoe UI, system-ui, sans-serif',
      'box-shadow:0 2px 8px rgba(0,0,0,.25)',
    ].join(';');
    el.textContent = 'Award Overlay: local API offline';
    document.documentElement.appendChild(el);
  }
}
