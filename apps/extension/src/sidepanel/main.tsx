import { createRoot } from 'react-dom/client';
import { useEffect, useState, type CSSProperties } from 'react';
import { DEFAULT_API_BASE } from '@afo/config';
import type { AwardOffer } from '@afo/contracts';
import {
  AMEX_TRANSFER_FEATURE_ENABLED,
  AMEX_TRANSFER_IRREVERSIBILITY_WARNING,
  transferPathsForProgram,
} from '../overlay/amex-transfers';
import { computeCpp } from '../overlay/cpp';
import type { ExtensionResponse, OverlayMatchBundle } from '../overlay/messages';

const styles: Record<string, CSSProperties> = {
  page: {
    fontFamily: 'Georgia, "Times New Roman", serif',
    padding: 16,
    color: '#1a1a1a',
    background: 'linear-gradient(180deg, #f7f4ef 0%, #efe8dc 100%)',
    minHeight: '100vh',
  },
  h1: { fontSize: 20, margin: '0 0 8px' },
  muted: { color: '#555', fontSize: 13 },
  card: {
    marginTop: 12,
    padding: 12,
    borderTop: '1px solid #d4cbb8',
  },
  badge: {
    display: 'inline-block',
    padding: '2px 6px',
    borderRadius: 3,
    background: '#e8e0d2',
    fontSize: 12,
    marginRight: 6,
  },
  warn: {
    marginTop: 8,
    padding: 8,
    background: '#fff4e5',
    border: '1px solid #e0c080',
    fontSize: 12,
  },
  btn: {
    marginTop: 8,
    padding: '6px 10px',
    border: '1px solid #444',
    background: '#1f1f1f',
    color: '#f5f5f5',
    cursor: 'pointer',
    fontFamily: 'inherit',
  },
};

function SidePanelApp() {
  const [selection, setSelection] = useState<OverlayMatchBundle | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    chrome.runtime.sendMessage({ type: 'afo.sidepanel.getSelection' }, (res: ExtensionResponse) => {
      if (res?.ok && 'selection' in res) setSelection(res.selection);
      else setError('No itinerary selected — click an overlay badge on Google Flights.');
    });
  }, []);

  if (!selection) {
    return (
      <main style={styles.page}>
        <h1 style={styles.h1}>Award Flight Overlay</h1>
        <p style={styles.muted}>{error ?? 'Waiting for a badge selection…'}</p>
        <p style={styles.muted}>Local API: {DEFAULT_API_BASE}</p>
      </main>
    );
  }

  const best = selection.best;
  const ranked = selection.comparisons
    .map((c) => ({
      match: c.match,
      offer: selection.offers.find((o) => o.offer_id === c.offer_id),
    }))
    .filter((x): x is { match: typeof x.match; offer: AwardOffer } => Boolean(x.offer))
    .filter((x) => x.match.verdict !== 'NO_MATCH')
    .sort((a, b) => a.offer.points - b.offer.points);

  const cpp =
    best && selection.cashPrice != null
      ? computeCpp({
          cashPrice: selection.cashPrice,
          awardTaxesFees: best.offer.taxes_fees,
          awardPoints: best.offer.points,
          allowPointsRecommendation: selection.displayVerdict === 'MATCHED',
        })
      : null;

  const transfers = best ? transferPathsForProgram(best.offer.program) : [];
  const bookingUrl =
    best?.offer.booking_link ||
    `https://example.invalid/book?program=${encodeURIComponent(best?.offer.program ?? '')}`;

  return (
    <main style={styles.page}>
      <h1 style={styles.h1}>Award details</h1>
      <p style={styles.muted}>
        Phase {selection.phase === 'EXPANDED_PARSED' ? 'expanded' : 'collapsed'} · all figures
        estimated
      </p>
      {selection.displayVerdict && (
        <p>
          <span style={styles.badge}>{selection.displayVerdict}</span>
          {selection.displayVerdict === 'POSSIBLE_MATCH' && (
            <span style={styles.muted}>No confirmed flight number — estimate only</span>
          )}
        </p>
      )}

      {ranked.map(({ offer, match }) => (
        <section key={offer.offer_id} style={styles.card}>
          <strong>
            {offer.points.toLocaleString()} pts · {offer.program}
          </strong>
          <div style={styles.muted}>
            {offer.provider_display_name} · {offer.verification_status} · confidence{' '}
            {(match.confidence * 100).toFixed(0)}%
          </div>
          <div style={styles.muted}>Observed {new Date(offer.observed_at).toLocaleString()}</div>
          <p style={{ fontSize: 13 }}>{match.explanation}</p>
          <p style={styles.muted}>
            Provenance: {offer.provenance.provider_display_name} / {offer.provenance.ingest_method}
          </p>
        </section>
      ))}

      {cpp && (
        <section style={styles.card}>
          <h2 style={{ fontSize: 16, margin: 0 }}>CPP (estimated)</h2>
          <p style={{ margin: '8px 0' }}>
            {cpp.cppCents == null ? '—' : `${cpp.cppCents.toFixed(2)}¢ per point`}
          </p>
          <p style={styles.muted}>{cpp.recommendationLabel}</p>
          <ul style={{ fontSize: 13, paddingLeft: 18 }}>
            <li>Cash price: {cpp.inputs.cashPrice}</li>
            <li>Award taxes/fees: {cpp.inputs.awardTaxesFees}</li>
            <li>Award points: {cpp.inputs.awardPoints}</li>
            <li>Numerator (cash − taxes): {cpp.inputs.numerator ?? '—'}</li>
            <li>
              <code>{cpp.inputs.formula}</code>
            </li>
          </ul>
        </section>
      )}

      {AMEX_TRANSFER_FEATURE_ENABLED && (
        <section style={styles.card}>
          <h2 style={{ fontSize: 16, margin: 0 }}>Amex transfer paths (static)</h2>
          <div style={styles.warn}>{AMEX_TRANSFER_IRREVERSIBILITY_WARNING}</div>
          {transfers.length === 0 ? (
            <p style={styles.muted}>No curated Amex path for this program in the static table.</p>
          ) : (
            <ul style={{ fontSize: 13, paddingLeft: 18 }}>
              {transfers.map((t) => (
                <li key={t.id}>
                  {t.programDisplayName} · {t.ratioLabel}
                  {t.notes ? ` — ${t.notes}` : ''}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <button
        type="button"
        style={styles.btn}
        onClick={() => window.open(bookingUrl, '_blank', 'noopener,noreferrer')}
      >
        Open booking (placeholder)
      </button>
    </main>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<SidePanelApp />);
}
