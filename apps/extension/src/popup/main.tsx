/**
 * Popup fallback shell (ADR-008). Side panel is primary.
 */
import { createRoot } from 'react-dom/client';
import { DEFAULT_API_BASE } from '@afo/config';

function Popup() {
  return (
    <main style={{ fontFamily: 'Georgia, serif', padding: 12, width: 280 }}>
      <h1 style={{ fontSize: 16, marginTop: 0 }}>Award Flight Overlay</h1>
      <p style={{ fontSize: 13 }}>
        Open Google Flights to see estimated award badges. Click a badge for the side panel.
      </p>
      <p style={{ fontSize: 12, color: '#555' }}>API: {DEFAULT_API_BASE}</p>
    </main>
  );
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<Popup />);
