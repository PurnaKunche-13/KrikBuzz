'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../supabase-auth';
export default function OAuthCallback() {
  const [error, setError] = useState(''),
    started = useRef(false),
    router = useRouter();
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    async function finish() {
      const target =
        sessionStorage.getItem('kb:oauth-return') === '/admin' ? '/admin' : '/';
      router.prefetch(target);
      const c = supabase();
      if (!c) throw new Error('Supabase is not configured');
      const query = new URLSearchParams(window.location.search);
      const code = query.get('code');
      if (!code)
        throw new Error(
          query.get('error_description') || 'Google sign-in was not completed',
        );
      const { error } = await c.auth.exchangeCodeForSession(code);
      if (error) throw error;
      sessionStorage.setItem('kb:auth-exchanged', String(Date.now()));
      sessionStorage.removeItem('kb:oauth-return');
      router.replace(target);
    }
    void finish().catch((e) => setError(e.message || String(e)));
  }, [router]);
  return (
    <main className="authbox panel inner">
      <h1>Google sign-in</h1>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <a href="/">Return to Krikbuzz Live</a>
        </>
      ) : (
        <div role="status" className="auth-progress">
          <span className="auth-spinner" />
          Completing secure sign-in…
        </div>
      )}
    </main>
  );
}
