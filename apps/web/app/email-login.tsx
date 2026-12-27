'use client';

import { useId, useRef, useState } from 'react';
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
    [showPassword, setShowPassword] = useState(false),
    [name, setName] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const pending = useRef(false);
  const passwordId = useId();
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
        setShowPassword(false);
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
      <div className="password-field">
        <label htmlFor={passwordId}>Password</label>
        <div className="password-input-wrap">
          <input
            id={passwordId}
            type={showPassword ? 'text' : 'password'}
            name="password"
            autoComplete={creating ? 'new-password' : 'current-password'}
            required
            disabled={locked}
            minLength={creating ? 8 : 1}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            type="button"
            className="password-visibility"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            aria-controls={passwordId}
            aria-pressed={showPassword}
            title={showPassword ? 'Hide password' : 'Show password'}
            disabled={locked}
            onClick={() => setShowPassword((visible) => !visible)}
          >
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {showPassword ? (
                <>
                  <path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.8 5.3a10.3 10.3 0 0 1 2.2-.3c5 0 8.5 4.5 10 7a15.5 15.5 0 0 1-3.4 4.1M6.3 6.3A17.6 17.6 0 0 0 2 12c1.5 2.5 5 7 10 7 1.4 0 2.7-.3 3.9-.9" />
                </>
              ) : (
                <>
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
                  <circle cx="12" cy="12" r="3" />
                </>
              )}
            </svg>
          </button>
        </div>
      </div>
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
            setShowPassword(false);
            setError('');
          }}
        >
          {creating ? 'Already have an account? Sign in' : 'New fan? Create account'}
        </button>
      )}
    </form>
  );
}
