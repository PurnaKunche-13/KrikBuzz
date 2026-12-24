import './globals.css';
import type { Metadata } from 'next';
import { serverOrigin } from './origin';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Krikbuzz Live — Cricket never stops',
  description: 'A cricket social platform in development',
  manifest: '/manifest.webmanifest',
  applicationName: 'Krikbuzz Live',
};
export default function Layout({ children }: { children: React.ReactNode }) {
  const api = process.env.KB_SINGLE_SITE === 'true' ? '/api' : serverOrigin();
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const origins = [url, api].flatMap((value) => {
    try {
      return value ? [new URL(value).origin] : [];
    } catch {
      return [];
    }
  });
  return (
    <html
      lang="en"
      data-api={api}
      data-release="0.15.10"
      data-auth-url={url}
      data-auth-key={key?.startsWith('sb_publishable_') ? key : undefined}
    >
      <head>
        {[...new Set(origins)].map((origin) => (
          <link key={origin} rel="preconnect" href={origin} crossOrigin="anonymous" />
        ))}
      </head>
      <body>{children}</body>
    </html>
  );
}
