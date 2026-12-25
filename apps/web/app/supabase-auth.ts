'use client';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
let client: SupabaseClient | undefined;
export function supabase() {
  const config =
    typeof document === 'undefined' ? undefined : document.documentElement.dataset;
  const url = config?.authUrl || process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = config?.authKey || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return (client ??= createClient(url, key, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: false,
      persistSession: true,
      autoRefreshToken: true,
    },
  }));
}
export function setEmailSession(token: string) {
  if (token) sessionStorage.setItem('kb:email-session', token);
  else sessionStorage.removeItem('kb:email-session');
  window.dispatchEvent(new Event('kb:email-session'));
}
export async function googleSignIn(destination: '/' | '/admin') {
  setEmailSession('');
  const c = supabase();
  if (!c)
    throw new Error(
      'Configure Supabase URL and publishable key, then rebuild the website.',
    );
  sessionStorage.setItem('kb:oauth-return', destination);
  sessionStorage.setItem('kb:auth-start', String(Date.now()));
  sessionStorage.removeItem('kb:auth-exchanged');
  sessionStorage.removeItem('kb:auth-last');
  const { error } = await c.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + '/auth/callback' },
  });
  if (error) {
    sessionStorage.removeItem('kb:auth-start');
    throw error;
  }
}
export async function signOut() {
  const local = sessionStorage.getItem('kb:email-session');
  setEmailSession('');
  if (local) return;
  const c = supabase();
  if (c) {
    const { error } = await c.auth.signOut({ scope: 'global' });
    if (error) throw error;
  }
}
// Store only timings, never credentials or identity data.
export function completeAuthTiming() {
  try {
    const start = Number(sessionStorage.getItem('kb:auth-start') || 0),
      exchange = Number(sessionStorage.getItem('kb:auth-exchanged') || 0);
    if (start > 0 && exchange >= start) {
      const now = Date.now();
      const timing = { totalMs: now - start, callbackToProfileMs: now - exchange };
      sessionStorage.setItem('kb:auth-last', JSON.stringify(timing));
      sessionStorage.removeItem('kb:auth-start');
      sessionStorage.removeItem('kb:auth-exchanged');
      return timing;
    }
  } catch {}
  return null;
}
export function useSession() {
  const [token, setToken] = useState(''),
    [ready, setReady] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const local = () => sessionStorage.getItem('kb:email-session') || '';
    const onEmail = () => {
      setToken(local());
      setReady(true);
      setError('');
    };
    window.addEventListener('kb:email-session', onEmail);
    if (local()) {
      onEmail();
    }
    let c: SupabaseClient | null;
    try {
      c = supabase();
    } catch (e) {
      setError(String(e));
      setReady(true);
      return () => window.removeEventListener('kb:email-session', onEmail);
    }
    if (!c) {
      setReady(true);
      return () => window.removeEventListener('kb:email-session', onEmail);
    }
    // INITIAL_SESSION is emitted after Supabase loads its persisted session.
    // Do not issue a second getSession request racing the subscription.
    let initialized = false;
    const {
      data: { subscription },
    } = c.auth.onAuthStateChange((_event, session) => {
      if (alive) {
        initialized = true;
        setToken(local() || session?.access_token || '');
        setReady(true);
        setError('');
      }
    });
    const timeout = setTimeout(() => {
      if (alive && !initialized) {
        setReady(true);
        setError(
          'Session is taking longer than expected. Check the network or try again.',
        );
      }
    }, 8000);
    return () => {
      alive = false;
      window.removeEventListener('kb:email-session', onEmail);
      clearTimeout(timeout);
      subscription.unsubscribe();
    };
  }, []);
  return { token, ready, error };
}
