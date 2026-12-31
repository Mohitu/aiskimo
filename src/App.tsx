/**
 * Client shell for admin + local Vite fallback.
 * Trust Index HTML is SSR'd by the Worker; legacy /agents redirects to /archive/agents.
 */

import { lazy, Suspense } from 'react';

import { color, font } from '@/theme/tokens';

const AdminPage = lazy(() => import('@/components/admin/AdminPage'));

function CenteredNote({ text, tone = 'default' }: { text: string; tone?: 'default' | 'error' }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: 24,
        background: color.appBg,
        color: tone === 'error' ? '#b42318' : color.textStrong,
        fontFamily: font.sans,
      }}
    >
      {text}
    </div>
  );
}

function TrustIndexFallback() {
  return (
    <div style={{ minHeight: '100vh', background: color.appBg, fontFamily: font.sans }}>
      <main style={{ maxWidth: 720, margin: '0 auto', padding: '72px 24px' }}>
        <p style={{ margin: 0, fontSize: 13, letterSpacing: '0.08em', color: color.textMuted }}>
          AI×CYBER
        </p>
        <h1
          style={{
            margin: '10px 0 0',
            fontSize: 42,
            lineHeight: 1.1,
            fontWeight: 700,
            color: color.textStrong,
          }}
        >
          AIskimo
        </h1>
        <p
          style={{
            margin: '14px 0 0',
            fontSize: 17.5,
            lineHeight: 1.6,
            color: color.textSecondary,
            maxWidth: 620,
          }}
        >
          Full server-rendered Trust Index pages are served by the Worker / API. This shell appears
          when SSR is unavailable locally.
        </p>
        <div style={{ display: 'flex', gap: 10, marginTop: 22, flexWrap: 'wrap' }}>
          <a
            href="/methodology"
            style={{
              padding: '11px 20px',
              borderRadius: 12,
              background: color.inkDeep,
              color: '#fff',
              fontSize: 14.5,
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            Methodology
          </a>
          <a
            href="/archive/agents"
            style={{
              padding: '11px 18px',
              borderRadius: 12,
              border: `1px solid ${color.borderCard}`,
              background: color.surface,
              color: color.textStrong,
              fontSize: 14.5,
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            Agent archive
          </a>
          <a
            href="mailto:hello@aixcyber.com"
            style={{ padding: '11px 18px', fontSize: 14.5, fontWeight: 600 }}
          >
            hello@aixcyber.com
          </a>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  const path =
    typeof window === 'undefined' ? '' : window.location.pathname.replace(/\/+$/, '') || '/';

  if (path === '/admin' || path.startsWith('/admin/')) {
    return (
      <Suspense fallback={<CenteredNote text="Loading…" />}>
        <AdminPage />
      </Suspense>
    );
  }

  return <TrustIndexFallback />;
}
