import { GA_TRACKING_ID } from '@/features/analytics'
import styles from '@/styles/global.css?inline'
import { Outlet, Scripts, ScrollRestoration } from 'react-router'
import { Providers } from './providers'

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />

        <title>Leitmotif</title>
        <meta
          name="description"
          content="Local-first piano practice with engraved sheet music, Sheet Hero, and Piano Roll."
        />

        {/* Open Graph */}
        <meta property="og:type" content="website" />
        <meta property="og:title" content="Leitmotif" />
        <meta property="og:site_name" content="Leitmotif" />
        <meta
          property="og:description"
          content="Local-first piano practice with engraved sheet music, Sheet Hero, and Piano Roll."
        />
        <meta property="og:image" content="/images/og-image.jpg?v=3" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content="/images/og-image.jpg?v=3" />

        {/* Favicons & PWA Manifest */}
        <link rel="icon" type="image/png" href="/images/favicon.png" />
        <link rel="apple-touch-icon" href="/images/favicon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="theme-color" content="#0b0b0e" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try { var t = localStorage.getItem('leitmotif-theme'); document.documentElement.dataset.theme = t === 'light' ? 'light' : 'dark'; } catch (e) {}`,
          }}
        />

        {/* Global Site Tag (gtag.js) - Google Analytics (optional) */}
        {GA_TRACKING_ID && (
          <>
            <script defer src={`https://www.googletagmanager.com/gtag/js?id=${GA_TRACKING_ID}`} />
            <script
              dangerouslySetInnerHTML={{
                __html: `
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', '${GA_TRACKING_ID}', {
      page_path: window.location.pathname,
    });`,
              }}
            />
          </>
        )}

        {/* Manually inserted styles */}
        <style dangerouslySetInnerHTML={{ __html: styles }} />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
        {import.meta.env.PROD && (
          <script
            dangerouslySetInnerHTML={{
              __html: `if ('serviceWorker' in navigator) { window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); }); }`,
            }}
          />
        )}
      </body>
    </html>
  )
}

export default function App() {
  return (
    <Providers>
      <Outlet />
    </Providers>
  )
}
