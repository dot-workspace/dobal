'use client';

import { FormEvent, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { createClient, type Session } from '@supabase/supabase-js';

const ALLOWED_ORIGINS = new Set([
  'https://dobal.vercel.app',
  'https://golangi.web.app',
  'https://drivepool-3s9r.onrender.com',
  'https://labelshorting.netlify.app',
  'https://dot-seller.vercel.app',
  'https://dot-ledger.vercel.app',
  'https://ledger-dot.vercel.app',
  'https://ledger-seven-dun.vercel.app',
  'https://dot-notes-ten.vercel.app',
  'https://dot-notes.vercel.app',
  'https://evolve-dot.vercel.app',
  'https://dot-evolve.vercel.app',
  'https://listing-studio.gonesharma033.workers.dev',
  'https://dotworkspace.vercel.app',
]);

const PENDING_OAUTH_KEY = 'dot_id:pending_oauth:v1';

interface PendingOAuth {
  appId: string;
  returnTo: string | null;
  startedAt: number;
}

function isAllowedReturnTo(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (ALLOWED_ORIGINS.has(u.origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(u.origin)) {
      return u.toString();
    }
  } catch {
    // ignore invalid URL
  }
  return null;
}

function encodeBase64Url(obj: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function readPendingOAuth(): PendingOAuth | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_OAUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingOAuth;
    // Expire after 10 minutes
    if (!parsed || Date.now() - parsed.startedAt > 10 * 60 * 1000) {
      window.sessionStorage.removeItem(PENDING_OAUTH_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29A11.99 11.99 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

function DotAuthInner() {
  const params = useSearchParams();
  const pendingRef = useRef<PendingOAuth | null>(null);
  if (pendingRef.current === null && typeof window !== 'undefined') {
    pendingRef.current = readPendingOAuth();
  }

  const appId = params.get('app') || pendingRef.current?.appId || 'dobal';
  const returnTo =
    isAllowedReturnTo(params.get('returnTo')) ||
    isAllowedReturnTo(pendingRef.current?.returnTo ?? null);

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const finishingRef = useRef(false);

  const client = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anon) return null;
    return createClient(url, anon);
  }, []);

  const finishSignIn = useCallback(
    async (active: Session) => {
      if (finishingRef.current) return;
      finishingRef.current = true;
      setBusy(true);

      const pending = readPendingOAuth();
      const targetApp = params.get('app') || pending?.appId || 'dobal';
      const targetReturn =
        isAllowedReturnTo(params.get('returnTo')) ||
        isAllowedReturnTo(pending?.returnTo ?? null);

      try {
        window.sessionStorage.removeItem(PENDING_OAUTH_KEY);
      } catch {
        // ignore
      }

      let apps: string[] = [targetApp];
      try {
        const res = await fetch('/api/dot-id/apps', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${active.access_token}`,
          },
          body: JSON.stringify({ app: targetApp }),
        });
        const data = await res.json();
        if (Array.isArray(data.apps)) apps = data.apps;
      } catch {
        // fall back to current app
      }

      const payload = {
        accessToken: active.access_token,
        expiresAt: (active.expires_at ?? Math.floor(Date.now() / 1000) + 3600) * 1000,
        user: {
          id: active.user.id,
          email: active.user.email || '',
          name: active.user.user_metadata?.full_name || active.user.email?.split('@')[0] || 'Dot User',
        },
        apps,
      };

      try {
        window.localStorage.setItem('dot_id:session:v1', JSON.stringify(payload));
      } catch {
        // ignore storage errors
      }

      if (targetReturn) {
        const target = new URL(targetReturn);
        target.hash = `dot_id=${encodeBase64Url(payload)}`;
        window.location.assign(target.toString());
      } else {
        window.location.assign('/');
      }
    },
    [params],
  );

  useEffect(() => {
    const oauthErr = params.get('error_description') || params.get('error');
    if (oauthErr) {
      setError(decodeURIComponent(oauthErr.replace(/\+/g, ' ')));
    }
  }, [params]);

  useEffect(() => {
    if (!client) return;
    const returningFromOAuth = Boolean(
      readPendingOAuth() ||
        params.get('code') ||
        (typeof window !== 'undefined' && window.location.hash.includes('access_token=')),
    );

    client.auth.getSession().then(({ data }) => {
      if (data.session) {
        setSession(data.session);
        if (returningFromOAuth) {
          void finishSignIn(data.session);
        }
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (next && event === 'SIGNED_IN' && readPendingOAuth()) {
        void finishSignIn(next);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [client, params, finishSignIn]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!client) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'signup') {
        const { data, error: err } = await client.auth.signUp({ email: email.trim(), password });
        if (err) throw err;
        if (data.session) {
          await finishSignIn(data.session);
        } else {
          setNotice('Check your email to confirm your Dot ID account, then sign in.');
        }
      } else {
        const { data, error: err } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (err) throw err;
        if (data.session) await finishSignIn(data.session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function onGoogle() {
    if (!client) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const pending: PendingOAuth = {
        appId,
        returnTo,
        startedAt: Date.now(),
      };
      window.sessionStorage.setItem(PENDING_OAUTH_KEY, JSON.stringify(pending));
    } catch {
      // ignore storage errors
    }

    // Use a clean callback URL (without dynamic query params) so Supabase Redirect URLs match reliably
    const redirectTo = `${window.location.origin}/auth`;
    const { error: err } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (err) {
      setError(
        err.message.toLowerCase().includes('provider is not enabled')
          ? 'Google Sign-In is not enabled in Supabase yet. Enable Google under Supabase → Authentication → Providers.'
          : err.message,
      );
      setBusy(false);
    }
  }

  return (
    <main style={{
      minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20,
      background: 'radial-gradient(circle at top, #1f1b2e, #0d0d0d 70%)', color: '#f5f5f5',
      fontFamily: 'system-ui, -apple-system, sans-serif',
    }}>
      <section style={{
        width: 'min(400px, 100%)', padding: 28, borderRadius: 24,
        background: 'rgba(255,255,255,0.08)', backdropFilter: 'blur(24px)',
        border: '1px solid rgba(255,255,255,0.16)', boxShadow: '0 20px 60px rgba(0,0,0,0.45)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <img src="https://dotworkspace.vercel.app/assets/dot-workspace-icon.svg" alt="" width={36} height={20} />
          <strong style={{ fontSize: 16 }}>Dot ID</strong>
        </div>

        {!client ? (
          <p style={{ color: '#fca5a5', fontSize: 13, lineHeight: 1.5 }}>
            Dot ID is not configured yet: add <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in Vercel Environment Variables.
          </p>
        ) : session ? (
          <div>
            <h1 style={{ fontSize: 20, margin: '0 0 8px' }}>Continue as {session.user.email}</h1>
            <p style={{ fontSize: 13, color: '#cbd5e1', margin: '0 0 18px' }}>
              Sign in to <strong>{appId}</strong> with your Dot ID.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => finishSignIn(session)}
              style={{ width: '100%', padding: '11px 16px', borderRadius: 12, border: 0, background: '#fff', color: '#111', fontWeight: 600, cursor: 'pointer', marginBottom: 10 }}
            >
              {busy ? `Opening ${appId}…` : `Continue to ${appId}`}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => { await client.auth.signOut(); setSession(null); }}
              style={{ width: '100%', padding: '10px 16px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: '#e2e8f0', cursor: 'pointer' }}
            >
              Use another account
            </button>
          </div>
        ) : (
          <>
            <h1 style={{ fontSize: 22, margin: '0 0 6px' }}>
              {mode === 'login' ? 'Sign in with Dot ID' : 'Create your Dot ID'}
            </h1>
            <p style={{ fontSize: 13, color: '#cbd5e1', margin: '0 0 20px' }}>
              One account for your connected Dot Workspace apps.
            </p>

            <button
              type="button"
              disabled={busy}
              onClick={onGoogle}
              style={{
                width: '100%', padding: '11px 16px', borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.22)',
                background: '#ffffff', color: '#111827', fontWeight: 600, fontSize: 14,
                cursor: busy ? 'not-allowed' : 'pointer',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                marginBottom: 14,
              }}
            >
              <GoogleIcon />
              <span>{busy ? 'Connecting to Google…' : 'Continue with Google'}</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '4px 0 14px', color: '#94a3b8', fontSize: 12 }}>
              <span style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.14)' }} />
              <span>or continue with email</span>
              <span style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.14)' }} />
            </div>

            <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="email"
                required
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{ padding: '11px 14px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(0,0,0,0.25)', color: '#fff', fontSize: 14 }}
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Password (min 8 chars)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{ padding: '11px 14px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(0,0,0,0.25)', color: '#fff', fontSize: 14 }}
              />
              <button
                type="submit"
                disabled={busy}
                style={{ padding: '11px 16px', borderRadius: 12, border: 0, background: 'rgba(255,255,255,0.16)', color: '#fff', fontWeight: 600, cursor: 'pointer', marginTop: 4 }}
              >
                {busy ? 'Please wait…' : mode === 'login' ? 'Sign in with Email' : 'Create account'}
              </button>
            </form>

            {error && <p style={{ color: '#fca5a5', fontSize: 13, marginTop: 12, lineHeight: 1.45 }}>{error}</p>}
            {notice && <p style={{ color: '#86efac', fontSize: 13, marginTop: 12, lineHeight: 1.45 }}>{notice}</p>}

            <button
              type="button"
              onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(''); setNotice(''); }}
              style={{ marginTop: 16, background: 'none', border: 0, color: '#cbd5e1', fontSize: 13, cursor: 'pointer', padding: 0 }}
            >
              {mode === 'login' ? 'Need a Dot ID? Create one' : 'Already have a Dot ID? Sign in'}
            </button>
          </>
        )}
      </section>
    </main>
  );
}

export default function DotAuthPage() {
  return (
    <Suspense fallback={null}>
      <DotAuthInner />
    </Suspense>
  );
}
