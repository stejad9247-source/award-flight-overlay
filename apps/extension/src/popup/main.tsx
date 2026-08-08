import { createRoot } from 'react-dom/client';

function Popup() {
  return (
    <main style={{ fontFamily: 'Segoe UI, system-ui, sans-serif', padding: 12, width: 280 }}>
      <strong>Award Flight Overlay</strong>
      <p style={{ marginTop: 8 }}>
        Popup fallback shell. Prefer the Side Panel for details (ADR-008).
      </p>
    </main>
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<Popup />);
}
