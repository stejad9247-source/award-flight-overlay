import { createRoot } from 'react-dom/client';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { DEFAULT_API_BASE } from '@afo/config';
import {
  AMEX_TRANSFER_FEATURE_ENABLED,
  AMEX_TRANSFER_IRREVERSIBILITY_WARNING,
  transferPathsForProgram,
} from '../overlay/amex-transfers';
import { computeCpp } from '../overlay/cpp';
import {
  availablePrograms,
  buildOfferRows,
  filterAndSortOffers,
  type OfferSortKey,
} from '../overlay/offer-view';
import type {
  ExtensionResponse,
  FlexibleDateResult,
  OverlayMatchBundle,
} from '../overlay/messages';
import { Watchlist } from './watchlist';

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
  controls: {
    marginTop: 12,
    padding: 10,
    border: '1px solid #d4cbb8',
    background: '#fbf9f5',
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    fontSize: 12,
  },
  control: { display: 'flex', alignItems: 'center', gap: 4 },
  input: { font: 'inherit', padding: '2px 4px', width: 90 },
  chip: {
    display: 'inline-block',
    padding: '1px 5px',
    borderRadius: 3,
    fontSize: 11,
    border: '1px solid #b9ac90',
  },
  synthetic: { background: '#f0ece3', color: '#6a6250' },
  real: { background: '#e6f0e8', color: '#2f6f4e' },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(78px, 1fr))',
    gap: 6,
    marginTop: 8,
  },
  day: {
    border: '1px solid #d4cbb8',
    borderRadius: 4,
    padding: '4px 6px',
    fontSize: 11,
    background: '#fff',
  },
  dayBest: { borderColor: '#2f6f4e', background: '#eef6f1' },
};

const SORT_OPTIONS: Array<{ id: OfferSortKey; label: string }> = [
  { id: 'points', label: 'Fewest points' },
  { id: 'cpp', label: 'Best cents/point' },
  { id: 'taxes', label: 'Lowest taxes' },
  { id: 'seats', label: 'Most seats' },
  { id: 'program', label: 'Program A–Z' },
];

function FlexibleDates({ bundle }: { bundle: OverlayMatchBundle }) {
  const [data, setData] = useState<FlexibleDateResult | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const seg = bundle.hostItinerary.segments[0];
  const origin = seg?.origin ?? '';
  const destination = bundle.hostItinerary.segments.at(-1)?.destination ?? '';
  const baseDate = String(seg?.dep_local ?? '').slice(0, 10);

  const run = () => {
    if (!origin || !destination || !baseDate) {
      setState('error');
      setMessage('This card has no usable route/date.');
      return;
    }
    // Center a two-week window on the selected date.
    const start = new Date(`${baseDate}T00:00:00`);
    start.setDate(start.getDate() - 3);
    const end = new Date(`${baseDate}T00:00:00`);
    end.setDate(end.getDate() + 10);

    setState('loading');
    setMessage(null);
    chrome.runtime.sendMessage(
      {
        type: 'afo.api.flexibleDates',
        origin,
        destination,
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        cabin: bundle.hostItinerary.cabin,
      },
      (res: ExtensionResponse) => {
        if (res?.ok && 'flexibleDates' in res) {
          setData(res.flexibleDates);
          setState('idle');
          return;
        }
        setState('error');
        setMessage(res && 'error' in res ? res.error : 'Flexible date search failed.');
      },
    );
  };

  return (
    <section style={styles.card}>
      <h2 style={{ fontSize: 16, margin: 0 }}>Cheapest nearby dates</h2>
      <p style={styles.muted}>
        {origin || '???'} → {destination || '???'} · around {baseDate || 'unknown date'}
      </p>
      <button type="button" style={styles.btn} onClick={run} disabled={state === 'loading'}>
        {state === 'loading' ? 'Checking dates…' : 'Check nearby dates'}
      </button>
      {message && <p style={styles.muted}>{message}</p>}
      {data && (
        <>
          <p style={styles.muted}>
            {data.best_date
              ? `Cheapest: ${data.best_date} at ${data.best_points?.toLocaleString()} pts`
              : 'No availability found in this window.'}
          </p>
          <div style={styles.grid}>
            {data.days.map((d) => (
              <div
                key={d.departure_date}
                style={{
                  ...styles.day,
                  ...(d.departure_date === data.best_date ? styles.dayBest : {}),
                }}
                title={d.program ? `${d.program} · ${d.offer_count} offer(s)` : 'No availability'}
              >
                <div>{d.departure_date.slice(5)}</div>
                <strong>
                  {d.cheapest_points == null
                    ? '—'
                    : `${Math.round(d.cheapest_points / 1000)}k`}
                </strong>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function SidePanelApp() {
  const [selection, setSelection] = useState<OverlayMatchBundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<OfferSortKey>('points');
  const [realOnly, setRealOnly] = useState(false);
  const [maxPoints, setMaxPoints] = useState<string>('');
  const [minSeats, setMinSeats] = useState<string>('');
  const [program, setProgram] = useState<string>('');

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
        <Watchlist bundle={null} />
      </main>
    );
  }

  const best = selection.best;
  const allRows = buildOfferRows(selection.offers, selection.comparisons);
  const programs = availablePrograms(allRows);
  const ranked = filterAndSortOffers(allRows, selection.cashPrice, {
    sort,
    realDataOnly: realOnly,
    programs: program ? [program] : [],
    maxPoints: maxPoints ? Number(maxPoints) : null,
    minSeats: minSeats ? Number(minSeats) : null,
  });
  const syntheticCount = allRows.filter((r) => r.offer.provider_id === 'mock').length;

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
      {selection.roundTrip && (
        <div style={styles.warn}>
          Round-trip search: awards are matched to the outbound flight only. The Google Flights
          cash price is a round-trip total, so cents-per-point is hidden.
        </div>
      )}
      {selection.displayVerdict && (
        <p>
          <span style={styles.badge}>{selection.displayVerdict}</span>
          {selection.displayVerdict === 'POSSIBLE_MATCH' && (
            <span style={styles.muted}>No confirmed flight number — estimate only</span>
          )}
        </p>
      )}

      <div style={styles.controls}>
        <label style={styles.control}>
          Sort
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as OfferSortKey)}
            style={{ font: 'inherit' }}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <label style={styles.control}>
          Program
          <select
            value={program}
            onChange={(e) => setProgram(e.target.value)}
            style={{ font: 'inherit' }}
          >
            <option value="">All</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>

        <label style={styles.control}>
          Max pts
          <input
            type="number"
            min={0}
            step={1000}
            value={maxPoints}
            onChange={(e) => setMaxPoints(e.target.value)}
            style={styles.input}
          />
        </label>

        <label style={styles.control}>
          Min seats
          <input
            type="number"
            min={0}
            max={9}
            value={minSeats}
            onChange={(e) => setMinSeats(e.target.value)}
            style={{ ...styles.input, width: 56 }}
          />
        </label>

        <label style={styles.control} title="Hide synthetic mock inventory">
          <input
            type="checkbox"
            checked={realOnly}
            onChange={(e) => setRealOnly(e.target.checked)}
          />
          Real data only
        </label>
      </div>

      <p style={styles.muted}>
        Showing {ranked.length} of {allRows.length} option{allRows.length === 1 ? '' : 's'}
        {syntheticCount > 0 && ` · ${syntheticCount} synthetic`}
      </p>

      {ranked.length === 0 && (
        <p style={styles.muted}>
          No options match these filters
          {realOnly && syntheticCount === allRows.length
            ? ' — every option here is synthetic mock inventory. Import real availability to see it.'
            : '.'}
        </p>
      )}

      {ranked.map(({ offer, match, programLabel: label, cppCents, isSynthetic }) => (
        <section key={offer.offer_id} style={styles.card}>
          <strong>
            {offer.points.toLocaleString()} pts · {label}
          </strong>{' '}
          <span style={{ ...styles.chip, ...(isSynthetic ? styles.synthetic : styles.real) }}>
            {isSynthetic ? 'synthetic' : 'your data'}
          </span>
          <div style={styles.muted}>
            + {offer.taxes_fees.toFixed(2)} {offer.tax_currency}
            {offer.seats != null && ` · ${offer.seats} seat${offer.seats === 1 ? '' : 's'}`}
            {cppCents != null && ` · ${cppCents.toFixed(2)}¢/pt`}
          </div>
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

      <FlexibleDates bundle={selection} />

      <Watchlist bundle={selection} />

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
