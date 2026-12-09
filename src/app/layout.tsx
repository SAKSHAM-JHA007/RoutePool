import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RoutePool — Shared Transportation for Last-Mile Logistics',
  description:
    'One ride. Multiple companies. Smarter delivery operations across Bengaluru logistics hubs.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans text-on-surface antialiased">
        {children}
      </body>
    </html>
  );
}
