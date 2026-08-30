import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import type {
  ExtensionResponse,
  OverlayMatchBundle,
  Watch,
  WatchCreatePayload,
  WatchEvaluation,
} from '../overlay/messages';

const styles: Record<string, CSSProperties> = {
  card: {
    marginTop: 12,
    padding: 12,
    borderTop: '1px solid #d4cbb8',
  },
  muted: { color: '#555', fontSize: 13 },
  btn: {
    marginTop: 8,
    marginRight: 6,
    padding: '6px 10px',
    border: '1px solid #444',
    background: '#1f1f1f',
    color: '#f5f5f5',
    cursor: 'pointer',
    fontFamily: 'inherit',
  },
  ghost: {
    background: '#fbf9f5',
    color: '#1f1f1f',
  },
  row: {
    marginTop: 8,
    padding: 8,
    border: '1px solid #d4cbb8',
    background: '#fff',
    fontSize: 12,
  },
  hit: {
    background: '#eef6f1',
    borderColor: '#2f6f4e',
  },
  form: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 6,
    marginTop: 8,
    fontSize: 12,
  },
  input: { font: 'inherit', padding: '2px 4px', width: '100%', boxSizing: 'border-box' },
  wide: { gridColumn: '1 / -1' },
};

function send<T extends ExtensionResponse>(
  message: Record<string, unknown>,
): Promise<T> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (res: T) => resolve(res));
  });
}

function nearbyWindow(isoDate: string): { start: string; end: string } {
  const start = new Date(`${isoDate}T00:00:00`);
  const end = new Date(`${isoDate}T00:00:00`);
  start.setDate(start.getDate() - 3);
  end.setDate(end.getDate() + 10);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

interface WatchForm {
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  cabin: string;
  max_points: string;
  label: string;
  real_data_only: boolean;
}

function emptyForm(bundle: OverlayMatchBundle | null): WatchForm {
  const seg = bundle?.hostItinerary.segments[0];
  const origin = seg?.origin ?? '';
  const destination = bundle?.hostItinerary.segments.at(-1)?.destination ?? '';
  const baseDate = String(seg?.dep_local ?? '').slice(0, 10);
  const window = baseDate ? nearbyWindow(baseDate) : { start: '', end: '' };
  return {
    origin,
    destination,
    start_date: window.start,
    end_date: window.end,
    cabin: bundle?.hostItinerary.cabin ?? 'economy',
    max_points: '',
    real_data_only: true,
    label: origin && destination ? `${origin}→${destination}` : '',
  };
}

export function Watchlist({ bundle }: { bundle: OverlayMatchBundle | null }) {
  const [form, setForm] = useState<WatchForm>(() => emptyForm(bundle));
  const [watches, setWatches] = useState<Watch[]>([]);
  const [evaluations, setEvaluations] = useState<Record<string, WatchEvaluation>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = async () => {
    const res = await send<ExtensionResponse>({ type: 'afo.api.watch.list' });
    if (res?.ok && 'watches' in res) {
      setWatches(res.watches);
      return;
    }
    setMessage(res && 'error' in res ? res.error : 'Could not load watches.');
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    setForm(emptyForm(bundle));
  }, [bundle]);

  const onField = <K extends keyof WatchForm>(key: K, value: WatchForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const payload: WatchCreatePayload = {
      origin: form.origin.trim().toUpperCase(),
      destination: form.destination.trim().toUpperCase(),
      start_date: form.start_date,
      end_date: form.end_date,
      cabin: form.cabin,
      max_points: form.max_points ? Number(form.max_points) : null,
      real_data_only: form.real_data_only,
      label: form.label.trim() || null,
    };
    const res = await send<ExtensionResponse>({ type: 'afo.api.watch.create', watch: payload });
    setBusy(false);
    if (res?.ok && 'watch' in res) {
      setMessage(`Watching ${res.watch.origin}→${res.watch.destination}. Check when you want an update.`);
      await refresh();
      return;
    }
    setMessage(res && 'error' in res ? res.error : 'Could not save watch.');
  };

  const check = async (watchId?: string) => {
    setBusy(true);
    setMessage(null);
    const res = await send<ExtensionResponse>({ type: 'afo.api.watch.check', watchId });
    setBusy(false);
    if (res?.ok && 'evaluation' in res) {
      setEvaluations((prev) => ({ ...prev, [res.evaluation.watch_id]: res.evaluation }));
      setMessage(res.evaluation.reason);
      await refresh();
      return;
    }
    if (res?.ok && 'evaluations' in res) {
      const next: Record<string, WatchEvaluation> = {};
      for (const ev of res.evaluations.evaluations) next[ev.watch_id] = ev;
      setEvaluations(next);
      setMessage(
        res.evaluations.triggered_count
          ? `${res.evaluations.triggered_count} watch(es) found availability.`
          : 'No watch found availability.',
      );
      await refresh();
      return;
    }
    setMessage(res && 'error' in res ? res.error : 'Check failed.');
  };

  const remove = async (watchId: string) => {
    setBusy(true);
    const res = await send<ExtensionResponse>({ type: 'afo.api.watch.delete', watchId });
    setBusy(false);
    if (res?.ok && 'deleted' in res) {
      setEvaluations((prev) => {
        const next = { ...prev };
        delete next[watchId];
        return next;
      });
      await refresh();
      return;
    }
    setMessage(res && 'error' in res ? res.error : 'Delete failed.');
  };

  return (
    <section style={styles.card}>
      <h2 style={{ fontSize: 16, margin: 0 }}>Watchlist</h2>
      <p style={styles.muted}>
        Saved locally. Checks run only when you click — this does not poll providers in the
        background.
      </p>

      <form onSubmit={(e) => void create(e)} style={styles.form}>
        <label>
          Origin
          <input
            required
            minLength={3}
            maxLength={3}
            value={form.origin}
            onChange={(e) => onField('origin', e.target.value)}
            style={styles.input}
          />
        </label>
        <label>
          Destination
          <input
            required
            minLength={3}
            maxLength={3}
            value={form.destination}
            onChange={(e) => onField('destination', e.target.value)}
            style={styles.input}
          />
        </label>
        <label>
          From
          <input
            required
            type="date"
            value={form.start_date}
            onChange={(e) => onField('start_date', e.target.value)}
            style={styles.input}
          />
        </label>
        <label>
          To
          <input
            required
            type="date"
            value={form.end_date}
            onChange={(e) => onField('end_date', e.target.value)}
            style={styles.input}
          />
        </label>
        <label>
          Max pts
          <input
            type="number"
            min={0}
            step={1000}
            value={form.max_points}
            onChange={(e) => onField('max_points', e.target.value)}
            style={styles.input}
          />
        </label>
        <label>
          Label
          <input
            value={form.label}
            onChange={(e) => onField('label', e.target.value)}
            style={styles.input}
          />
        </label>
        <label style={styles.wide}>
          <input
            type="checkbox"
            checked={form.real_data_only}
            onChange={(e) => onField('real_data_only', e.target.checked)}
          />{' '}
          Real data only (ignore synthetic mock inventory)
        </label>
        <div style={styles.wide}>
          <button type="submit" style={styles.btn} disabled={busy}>
            Watch this route
          </button>
          <button
            type="button"
            style={{ ...styles.btn, ...styles.ghost }}
            disabled={busy || watches.length === 0}
            onClick={() => void check()}
          >
            Check all now
          </button>
        </div>
      </form>

      {message && <p style={styles.muted}>{message}</p>}

      {watches.length === 0 && (
        <p style={styles.muted}>No watches yet. Save a route/date window to check later.</p>
      )}

      {watches.map((w) => {
        const ev = evaluations[w.watch_id];
        return (
          <div
            key={w.watch_id}
            style={{ ...styles.row, ...(ev?.triggered ? styles.hit : {}) }}
          >
            <strong>
              {w.label || `${w.origin}→${w.destination}`}
            </strong>
            <div style={styles.muted}>
              {w.origin}→{w.destination} · {w.start_date}–{w.end_date}
              {w.max_points != null && ` · ≤${w.max_points.toLocaleString()} pts`}
              {w.real_data_only && ' · real data only'}
            </div>
            {ev && (
              <div>
                {ev.triggered
                  ? `Hit: ${ev.best_points?.toLocaleString()} pts (${ev.hits.length} option${
                      ev.hits.length === 1 ? '' : 's'
                    })`
                  : ev.reason}
              </div>
            )}
            <button
              type="button"
              style={styles.btn}
              disabled={busy}
              onClick={() => void check(w.watch_id)}
            >
              Check
            </button>
            <button
              type="button"
              style={{ ...styles.btn, ...styles.ghost }}
              disabled={busy}
              onClick={() => void remove(w.watch_id)}
            >
              Remove
            </button>
          </div>
        );
      })}
    </section>
  );
}
