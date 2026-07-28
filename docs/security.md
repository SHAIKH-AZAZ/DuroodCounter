# Security notes

## Trust boundaries

- PostgreSQL is authoritative. Redis contains only rate-limit, presence,
  projection, and ranking state that can be rebuilt.
- Browser credentials are Secure, HttpOnly, SameSite=Lax cookies. Native
  clients may send the access token as a bearer token.
- Cookie-authenticated mutations require an allowed Origin and a matching CSRF
  token. Authorization is repeated inside every server mutation.
- Guest identity proves continuity of one browser, not a person. Guest counts
  affect global totals only and are never transferred to an account.
- Device signatures prove possession of a partner credential, not that a
  recitation occurred.

## Key handling

Generate local values with `pnpm keys:generate`; production keys belong in the
platform secret manager. ES256 JWT keys are selected by `kid` and the public
set is exposed through JWKS. Add the new key, publish it, switch signing, wait
past the ten-minute access-token lifetime, then retire the old key.

Refresh tokens are opaque, stored only as hashes, rotated after every use, and
revoked by family when reuse is detected. Password reset revokes every refresh
session. Admin and super-admin mutations require a recent TOTP step-up.

Partner secrets are encrypted at rest. Rotate by provisioning a new key ID,
allowing a bounded overlap, then revoking the old credential. A device request
is accepted only once per monotonic sequence and must be within the configured
freshness window.

## Release checks

Test CSRF, JWT issuer/audience substitution, refresh replay, OAuth state/nonce,
IDOR, role escalation, rate-limit bypass, device replay, upload validation,
and audit-log tampering against staging. Religious text, translations, audio,
imagery, and rights metadata require human approval before publication.
