import { AdminShell } from '@/components/AdminShell';
import { AdminAuthProvider } from '@/context/AuthContext';
import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './theme.css';
import './globals.css';
import { THEME_INIT_SCRIPT } from '@/lib/theme';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Clickcart Seller Console — Admin Operations',
  description: 'Dedicated seller operations, inventory management, order fulfillment, and analytics portal.',
};

export default function AdminRootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakarta.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="font-sans">
        <AdminAuthProvider>
          <AdminShell>{children}</AdminShell>
        </AdminAuthProvider>
      </body>
    </html>
  );
}
