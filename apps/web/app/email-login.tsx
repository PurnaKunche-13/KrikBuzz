'use client';

import { useRef, useState } from 'react';
import { request } from './http';
import { setEmailSession } from './supabase-auth';

type EmailLoginProps = {
  adminOnly?: boolean;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
};

export function EmailLogin({
  adminOnly = false,
  disabled = false,
  onBusyChange,
}: EmailLoginProps = {}) {
  const [signup, setSignup] = useState(false),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [name, setName] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const pending = useRef(false);
  const creating = !adminOnly && signup;
  const locked = disabled || busy;
  return (
    <form
      className="contract-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (disabled || pending.current) return;
        pending.current = true;
        setBusy(true);
        onBusyChange?.(true);
        setError('');
        try {
          const res = await request<{
            token: string;
            user?: { role: string };
          }>('/auth/' + (creating ? 'signup' : 'login'), '', 'POST', {
            email: email.trim(),
            password,
            ...(creating ? { name } : {}),
            ...(adminOnly ? { adminOnly: true } : {}),
          });
          // The server verifies credentials and role. Never save a fan's
          // session from the admin-only form, even on an older API.
          if (adminOnly && res.user?.role !== 'ADMIN') {
            throw new Error('Administrator access required. Use an authorized account.');
          }
          if (!res.token) throw new Error('Invalid sign-in response. Please retry.');
          setEmailSession(res.token);
          setPassword('');
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        } finally {
          pending.current = false;
          setBusy(false);
          onBusyChange?.(false);
        }
      }}
    >
      <h3>{creating ? 'Create fan account' : 'Sign in with email'}</h3>
      {creating && (
        <label>
          Name
          <input
            autoComplete="name"
            required
            disabled={locked}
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
          name="email"
          autoComplete="email"
          required
          disabled={locked}
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label>
        Password
        <input
          type="password"
          name="password"
          autoComplete={creating ? 'new-password' : 'current-password'}
          required
          disabled={locked}
          minLength={creating ? 8 : 1}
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
      <button type="submit" className="primary wide" disabled={locked}>
        {busy
          ? 'Please wait…'
          : creating
            ? 'Create account'
            : adminOnly
              ? 'Sign in as administrator'
              : 'Sign in'}
      </button>
      {!adminOnly && (
        <button
          type="button"
          className="secondary wide"
          disabled={locked}
          onClick={() => {
            setSignup(!signup);
            setError('');
          }}
        >
          {creating ? 'Already have an account? Sign in' : 'New fan? Create account'}
        </button>
      )}
    </form>
  );
}
