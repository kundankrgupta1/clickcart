import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './theme.css';
import './globals.css';
import { THEME_INIT_SCRIPT } from '@/lib/theme';
import { WmsAuthProvider } from '@/context/AuthContext';
import { WmsShell } from '@/components/WmsShell';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Clickcart WMS — Warehouse Operations',
  description: 'Receiving, stock, picking, packing and dispatch for Clickcart fulfilment centres.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={plusJakarta.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans">
        <WmsAuthProvider>
          <WmsShell>{children}</WmsShell>
        </WmsAuthProvider>
      </body>
    </html>
  );
}
