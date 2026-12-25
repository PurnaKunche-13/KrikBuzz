'use client';
import { useState } from 'react';
import { request } from './http';
import { setEmailSession } from './supabase-auth';
export function EmailLogin() {
  const [signup, setSignup] = useState(false),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [name, setName] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <form
      className="contract-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError('');
        try {
          const res = await request<{ token: string }>(
            '/auth/' + (signup ? 'signup' : 'login'),
            '',
            'POST',
            { email, password, ...(signup ? { name } : {}) },
          );
          setEmailSession(res.token);
          setPassword('');
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>{signup ? 'Create fan account' : 'Sign in with email'}</h3>
      {signup && (
        <label>
          Name
          <input
            autoComplete="name"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
      <label>
        Email
        <input
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label>
        Password
        <input
          type="password"
          autoComplete={signup ? 'new-password' : 'current-password'}
          required
          minLength={signup ? 8 : 1}
          maxLength={128}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="muted">
          {error}
        </p>
      )}
      <button className="primary wide" disabled={busy}>
        {busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
      </button>
      <button
        type="button"
        className="secondary wide"
        onClick={() => {
          setSignup(!signup);
          setError('');
        }}
      >
        {signup ? 'Already have an account? Sign in' : 'New fan? Create account'}
      </button>
    </form>
  );
}
