/**
 * Compact non-invasive badge DOM (ADR-004 / ADR-008).
 * MATCHED never shown without expanded flight-number posture.
 */

import type { AwardOffer, MatchResult } from '@afo/contracts';
import type { CardParsePhase } from './messages';

export const BADGE_ATTR = 'data-afo-badge';
export const BADGE_ROOT_CLASS = 'afo-badge-root';
export const API_OFFLINE_ID = 'afo-api-offline';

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
    onOpen: () => void;
  },
): HTMLElement {
  removeBadge(cardEl);
  const doc = cardEl.ownerDocument;
  const el = doc.createElement('button');
  el.type = 'button';
  el.setAttribute(BADGE_ATTR, opts.cardId);
  el.className = BADGE_ROOT_CLASS;
  el.style.cssText = [
    'display:inline-flex',
    'align-items:center',
    'gap:6px',
    'margin:6px 0 0',
    'padding:4px 8px',
    'border-radius:4px',
    'border:1px solid #c5c5c5',
    'background:#f8f6f1',
    'color:#1c1c1c',
    'font:12px/1.3 Segoe UI, system-ui, sans-serif',
    'cursor:pointer',
    'max-width:100%',
    'text-align:left',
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

  if (opts.verdict === 'MATCHED' && opts.phase === 'EXPANDED_PARSED') {
    el.textContent = `${pts} pts via ${prog} · ${observed}`;
    el.title = `MATCHED (estimated inventory) — ${opts.match.explanation}`;
    el.style.borderColor = '#2f6f4e';
    el.style.background = '#eef6f1';
  } else {
    // Collapsed / POSSIBLE_MATCH posture — never MATCHED styling
    el.textContent = `~${pts} pts via ${prog} · est.${observed ? ` · ${observed}` : ''}`;
    el.title = `POSSIBLE_MATCH (estimated) — ${opts.match.explanation}`;
    el.dataset.afoVerdict = 'POSSIBLE_MATCH';
  }

  el.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    opts.onOpen();
  });

  // Prefer appending near the end of the card without replacing host nodes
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
