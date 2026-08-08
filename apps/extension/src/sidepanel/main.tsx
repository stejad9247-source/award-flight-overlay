import { createRoot } from 'react-dom/client';
import { DEFAULT_API_BASE } from '@afo/config';

function SidePanel() {
  return (
    <main style={{ fontFamily: 'Segoe UI, system-ui, sans-serif', padding: 16 }}>
      <h1 style={{ fontSize: 18 }}>Award Flight Overlay</h1>
      <p>Phase 1 empty side panel shell. No Google Flights injection.</p>
      <p style={{ color: '#555' }}>Local API default: {DEFAULT_API_BASE}</p>
      <p style={{ color: '#555' }}>
        Detailed comparisons will open here from compact result badges (Phase 3).
      </p>
    </main>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<SidePanel />);
}
