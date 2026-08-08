import { DEFAULT_API_BASE } from '@afo/config';

export default function HomePage() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '48px 24px' }}>
      <p style={{ color: '#9aa7b5', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
        Local-first · Phase 1 shell
      </p>
      <h1 style={{ fontSize: '2rem', margin: '8px 0 16px' }}>Award Flight Overlay</h1>
      <p style={{ lineHeight: 1.6, color: '#c5ced8' }}>
        Personal cash vs points comparison for Google Flights. This dashboard shell is local-only.
        No live award providers, bookings, or account automation are enabled.
      </p>
      <ul style={{ lineHeight: 1.8, color: '#c5ced8' }}>
        <li>API default: {DEFAULT_API_BASE}</li>
        <li>Providers: Mock + Manual Import (planned)</li>
        <li>points.me: interface/stub only (disabled)</li>
      </ul>
    </main>
  );
}
