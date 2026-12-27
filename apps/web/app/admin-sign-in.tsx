'use client';

import { useState } from 'react';
import { EmailLogin } from './email-login';

export function AdminSignIn({
  googleBusy,
  onGoogleSignIn,
}: {
  googleBusy: boolean;
  onGoogleSignIn: () => void;
}) {
  const [emailBusy, setEmailBusy] = useState(false);

  return (
    <section className="panel inner authbox admin-authbox">
      <h2>Administrator sign-in</h2>
      <p className="muted">Use your authorized email/password or Google account.</p>
      <EmailLogin adminOnly disabled={googleBusy} onBusyChange={setEmailBusy} />
      <div className="admin-auth-separator" aria-hidden="true">
        <span>or</span>
      </div>
      <button
        type="button"
        className="secondary wide"
        disabled={googleBusy || emailBusy}
        onClick={onGoogleSignIn}
      >
        {googleBusy ? 'Opening Google…' : 'Continue with Google'}
      </button>
    </section>
  );
}
