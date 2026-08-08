import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { tokens } from '@afo/ui';

export const metadata: Metadata = {
  title: 'Award Flight Overlay',
  description: 'Local-first cash and award-flight comparison dashboard',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          background: tokens.colors.bg,
          color: tokens.colors.fg,
          fontFamily: tokens.fontFamily,
        }}
      >
        {children}
      </body>
    </html>
  );
}
