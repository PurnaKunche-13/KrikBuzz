# Admin control centre

## v0.19.4: configured administrator and password visibility

Add the following **private backend** variables in the existing Render web service (combined deployment) or API service (split deployment). For Docker locally, use the project's root .env. Replace the placeholders with your own values; never commit actual secrets.

```dotenv
AUTH_ADMIN_EMAIL=owner@example.test
AUTH_ADMIN_PASSWORD=replace-with-a-unique-strong-password
AUTH_JWT_SECRET=replace-with-a-private-random-signing-secret
```

- Preserve your existing AUTH_JWT_SECRET if it is at least 32 bytes. For a new secret use `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
- Save the environment and **redeploy** the latest source. The API creates a missing local administrator, verifies an unchanged password, or updates only the password hash of an existing unsuspended local ADMIN. A previously stored password is not required.
- A collision with a FAN, a Google-linked identity, or a suspended administrator is rejected. Choose a new dedicated email or review the account through an authorized administrator; do not convert a public fan account to an administrator implicitly.
- Password length must be 12–128 characters. Email is trimmed and normalized to lowercase; passwords are case-sensitive and are never trimmed.
- Render logs will show `Local administrator provisioning: created`, `ready`, or `password synchronized`. If they show `not configured`, the variables were not passed to the API. A startup failure explains an incomplete configuration or account conflict without logging secrets. Confirm /api/health reports release 0.19.4 before attempting login; a failed rolling deployment may leave an older version serving the site.
- Sign in at /admin. Use the eye button to show/hide the input. It is masked by default, and automatically masked on submit. Google OAuth and the existing ADMIN_EMAILS/ADMIN_USER_IDS allowlists remain supported separately.
- A configured local admin can be used without a Google administrator allowlist. The application still needs its existing Supabase settings for Google sign-in in real mode.
- The rotation changes only the hash and invalidates prior local administrator tokens. Existing pre-0.19.4 local administrator sessions must sign in again; fan and Google sessions are not changed. No database migration or test-user seed is necessary.
- For multiple API replicas, apply the same private environment to every replica before restarting. Do not keep a replica restarting with old credentials. Removing the environment keys does not delete a provisioned database account; revoke it using authorized admin controls. Use a unique strong password and rotate any password exposed in a screenshot.
- Windows: edit .env in the new project folder then run run-app.bat. Render: save environment changes with a redeploy. Do not put these secrets in frontend environment variables.

For a private database diagnosis, run this read-only query in Supabase SQL Editor after replacing the email:

```sql
SELECT "email", "role", "suspended", ("authSubject" IS NOT NULL) AS google_linked
FROM public."User"
WHERE lower("email") = lower('owner@example.test');
```

No returned row means the local administrator has not been provisioned. Do not select or share password hashes.

## v0.19.3: sign in directly with email/password or Google
Open /admin. Use an existing authorized local email/password admin or click Continue with Google. Local email/password login requires the existing private AUTH_JWT_SECRET (32+ characters), and the account must have the database ADMIN role and be unsuspended. The email-only admin form cannot create an account or change a role. Google users still require a confirmed identity and the owner-controlled allowlist. A Google-only identity cannot be converted into an email/password account by the sign-in form. The previous test-account seed SQL is optional for a private test database; it does not belong in a public production deployment and is not included in the source archive. No migration or changes to the existing administrator allowlist are needed.

## Earlier Google administrator setup
## Fix "Administrator access required"
The screenshot's 403 means the authenticated user was rejected by the server's administrator guard. It does not by itself establish whether the email is missing, Google identity metadata is incomplete, or the account is suspended. The updated /admin screen shows the authenticated account's email and explains allowlist/verification failures. No fan can grant itself admin privileges through a browser.

### Windows upgrade (preserve your existing data)
1. Stop the old local app (run stop-app.bat from the existing project). Back up your database and private .env file.
2. Extract the new ZIP to a new folder and copy only your original .env into the new krikbuzz-live project. Do not copy node_modules or replace/reset the Supabase database. If you have no .env, run setup.bat and configure Supabase, Google OAuth and cricket API.
3. Start Docker Desktop. Run run-app.bat. Prisma migrations add category/photo/version fields and a platform-update table without deleting existing products, redemption orders or points.
4. Open http://localhost:3000/admin and sign in using your own Google account. If access is rejected, note the exact email displayed.
5. Run configure-admin.bat in the **new** project folder. Enter that email, then press Enter at the optional UUID prompt unless the access diagnostic says Google email verification metadata was not confirmed. Confirm YES. It adds the email, keeps existing allowlist entries, and recreates the API service using .env.
6. Click Retry access. A verified administrator is promoted on the next authenticated request. If necessary sign out and sign in again. If there is a suspension error, the account must be reviewed by the project owner; the allowlist does not override suspensions.

Manual alternative:
```
ADMIN_EMAILS=your-exact-google-email@example.com
ADMIN_USER_IDS=
```
Use comma-separated exact emails for more than one administrator. Edit privately and run run-app.bat. Do not use a wildcard, public admin password, a client-side role, or disable RBAC.

### Optional immutable subject allowlist
If Supabase returns a confirmed account and linked Google identity but does not supply matching verified Google identity email metadata, the normal email route refuses admin access. The project owner may independently verify their **own** Supabase Authentication > Users account (email, project and Google identity) and copy its unique **User UID**. Add that UUID to ADMIN_USER_IDS in the server .env, or use the optional configure-admin.bat prompt. Do not use IDs supplied by another person; authorizing an ID grants that Auth account administrator access. A valid Supabase session, confirmed email and linked Google identity are still required. Never share API keys, OAuth secrets or database passwords. Remove revoked admins from both allowlists and recreate the API service; the stored role is recalculated per authenticated request.

If both Google allowlists are empty, otherwise valid Google users are fans; any local email/password administrators must be explicitly provisioned. For the Google method, keep the existing allowlist and confirmation requirements. The separate email/password login is limited to existing local accounts with server-assigned roles. The backend has no endpoint to grant oneself administrator privileges. The diagnostic is only accessible to the authenticated account and does not disclose other authorized accounts.

## Dashboard
- **Overview:** recent user/order metrics and catalogue counts.
- **Products:** add products, category, description, optional HTTPS image URL, fixed positive integer points price, available stock, active/hidden. Search and filter, edit existing products. A hidden item remains in order history. No cash. The image URL is only displayed in a browser, not fetched server-side. Active real-catalogue products appear on the fan reward store; demo items are excluded in real mode.
- **Orders:** latest 100 redemption orders with original points cost; mark pending orders fulfilled after physical delivery. Automatic shipping is not provided.
- **Platform updates:** publish/hide a persistent announcement or feature release note on the fan website. The fan website polls the public update endpoint once per minute. This is content management, not an arbitrary source-code deployment or remote command runner.
- **Management:** the existing controls for provider fixtures or simulator, users, moderation, predictions, and audit history.
- Price and stock edits are validated server-side. Concurrent redemptions increment a version; stale product edits fail with a conflict, rather than overwriting changed stock. Cancel the old form, refresh the catalogue and reopen the latest item. Existing orders retain original redeemed cost.

## Verification and limits
Local unit tests check role decisions, catalogue validation and stale edits; TypeScript build checks do not prove your Google/Supabase configuration. Run the new script and retry with your real account. Production auth/session, Windows script execution, migration against your database, provider API logos and performance were not verified.

## Product photo upload (v0.15.6)
See [Reward photo upload](REWARD-IMAGE-UPLOAD.md). Upload directly from the product form; images are converted to 640 × 640 WebP and stored using your existing database. No additional Supabase Storage configuration is needed.
