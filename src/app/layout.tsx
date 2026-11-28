import type { Metadata, Viewport } from 'next';
import { Fraunces, Inter } from 'next/font/google';
import { ServiceWorker } from '@/components/ServiceWorker';
import './globals.css';

const fraunces = Fraunces({ variable: '--font-fraunces', subsets: ['latin'], weight: ['500', '600', '700'] });
const inter = Inter({ variable: '--font-inter', subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Menu de la famille',
  description: 'Le menu de la semaine, décidé ensemble.',
  appleWebApp: { capable: true, title: 'Menu', statusBarStyle: 'black-translucent' },
};

export const viewport: Viewport = {
  themeColor: '#2B211A',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="fr" className={`${fraunces.variable} ${inter.variable} h-full antialiased`}>
      <body className="mx-auto min-h-full max-w-[520px]">
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
