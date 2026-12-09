# API Contracts: Two-Factor Authentication (TOTP)

**Feature**: 009-totp-2fa | **Date**: 2026-08-13

All endpoints require authentication (existing session/JWT) except the login-challenge exchange, which is authorized by the challenge token itself. All 2FA-mutating endpoints (enroll, verify, disable, regenerate) are rate-limited on the existing "expensive" tier (research.md §6); the login password step and the challenge exchange use the login rate-limit tier. Request/response models live in `src/web/models/auth_requests.py` / `auth_responses.py`; routers are `auth_totp_router.py`, `auth_session_router.py` and `admin_totp_policy_router.py` under `src/web/routers/`. Every state-changing action is audit-logged (FR-017) as `2fa.enroll_started`, `2fa.enabled`, `2fa.disabled`, `2fa.recovery_codes_regenerated`, `2fa.challenge_succeeded`, `2fa.recovery_code_used`, `2fa.challenge_failed`, `2fa.policy_updated`, plus `2fa.disable_failed` and `2fa.recovery_codes_regenerate_failed` for refused re-authentication. Secrets, codes, and recovery codes are never logged in plaintext.

Error bodies are `{"detail": "<fixed English message>"}`. They are not i18n keys; the UI shows its own localized text. The messages quoted below are the server strings.

## 1. Start enrollment

```
POST /api/auth/2fa/enroll
```

**Authorization**: any authenticated user without `totp_enabled=True`.

**Request body**: none.

**Responses**:

- `201 Created` (`TotpEnrollResponse`):

  ```json
  {
    "secret": "JBSWY3DPEHPK3PXP",
    "provisioning_uri": "otpauth://totp/PromptVault:alice?secret=...&issuer=PromptVault",
    "qr_svg": "<svg ...>...</svg>"
  }
  ```

- `409 Conflict` — user already has `totp_enabled=True` (`"Two-factor authentication is already enabled."`), or a concurrent enroll request created the pending credential first (`"Two-factor enrollment is already in progress."`).
- `429` — rate limit exceeded.

Starting enrollment again while unconfirmed replaces the pending secret (data-model.md, `TotpCredential` lifecycle).

## 2. Confirm enrollment

```
POST /api/auth/2fa/verify
```

**Authorization**: any authenticated user with a pending (unconfirmed) `TotpCredential`.

**Request body** (`TotpVerifyRequest`):

```json
{ "code": "123456" }
```

**Responses**:

- `200 OK` (`TotpConfirmResponse`) — activates 2FA, issues recovery codes exactly once:

  ```json
  {
    "enabled": true,
    "recovery_codes": ["xxxx-xxxx", "xxxx-xxxx", "... (10 total)"]
  }
  ```

- `400 Bad Request` — no pending enrollment to confirm (`"No pending two-factor authentication enrollment found. Please start enrollment again."`).
- `401 Unauthorized` — code incorrect or outside the ±1 time-step window (FR-006). Body `{"detail": "Invalid or expired authentication code."}`.
- `422` — malformed body (`code` must be 6 to 32 characters).
- `429` — rate limit exceeded.

`recovery_codes` is returned only in this response; it is never retrievable again (FR-003).

## 3. Disable 2FA

```
POST /api/auth/2fa/disable
```

**Authorization**: any authenticated user with `totp_enabled=True`.

**Request body** (`TotpDisableRequest`):

```json
{ "password": "current-password", "code": "123456" }
```

`code` accepts either a current TOTP code or an unused recovery code.

**Responses**:

- `204 No Content` — 2FA disabled; `TotpCredential` and all recovery codes deleted (FR-012).
- `401 Unauthorized` — wrong password or code. Body `{"detail": "Incorrect password or authentication code."}` (generic — does not reveal which factor was wrong). A wrong attempt advances the shared lockout counter.
- `423 Locked` — the failed attempt reached the lockout threshold (FR-010).
- `429` — rate limit exceeded.

## 4. Regenerate recovery codes

```
POST /api/auth/2fa/recovery-codes/regenerate
```

**Authorization**: any authenticated user with `totp_enabled=True`.

**Request body** (`TotpDisableRequest` — same shape, password + code):

```json
{ "password": "current-password", "code": "123456" }
```

**Responses**:

- `200 OK` (`TotpConfirmResponse`, reused, so it includes `enabled`):

  ```json
  { "enabled": true, "recovery_codes": ["xxxx-xxxx", "... (10 total)"] }
  ```

  All previously issued codes are invalidated in the same transaction (FR-013).

- `401 Unauthorized` — wrong password or code (same generic body as §3; advances the lockout counter).
- `423 Locked` — the failed attempt reached the lockout threshold.
- `429` — rate limit exceeded.

## 5. Login — password step (modified existing endpoint)

```
POST /api/auth/login
```

**Authorization**: none (public, existing behavior).

**Responses** (modified):

- `200 OK`, existing body (`TokenResponse`, plus HTTP-only `access_token` and `refresh_token` cookies) — when the user has `totp_enabled=False` (unchanged behavior, FR-005 last clause). The body carries `enrollment_required` (see §7).
- `200 OK`, new shape when `totp_enabled=True` (`TotpChallengeIssuedResponse`):

  ```json
  {
    "challenge_token": "eyJhbGciOi...",
    "expires_in": 120
  }
  ```

  No access/refresh tokens are issued at this step (FR-005).

- `401 Unauthorized` — bad credentials, a locked account (the message states the lockout) or an inactive account (unchanged). The password step does **not** return `423`.
- `429` — rate limit exceeded or session limit reached (unchanged).

## 6. Login — 2FA exchange (new endpoint)

```
POST /api/auth/login/2fa
```

**Authorization**: none (public) — authorized by a valid, unconsumed, unexpired `challenge_token`.

**Request body** (`TotpChallengeExchangeRequest`):

```json
{ "challenge_token": "eyJhbGciOi...", "code": "123456" }
```

`code` accepts either a current TOTP code or an unused recovery code (FR-008).

**Responses**:

- `200 OK` — existing full-login response body (access + refresh tokens, with the same cookies as §5), challenge marked consumed.
- `401 Unauthorized` — wrong code. Body `{"detail": "Invalid or expired authentication code."}`; counts toward shared lockout (FR-010). Also returned for an inactive account.
- `410 Gone` — challenge expired (120 seconds) or already consumed (FR-009, Edge Cases). Body `{"detail": "Your two-factor authentication challenge has expired. Please log in again."}`; client must restart from `/api/auth/login`.
- `422` — malformed body.
- `423 Locked` — account locked by the shared counter.
- `429` — rate limit exceeded or session limit reached.

## 7. Admin — get/set required-2FA role policy

```
GET  /api/admin/2fa/policy
PUT  /api/admin/2fa/policy
```

**Authorization**: `admin` role only.

**GET response** (`TotpPolicyResponse`):

```json
{ "roles": [{"role": "admin", "required": true}, {"role": "editor", "required": false}, {"role": "viewer", "required": false}] }
```

**PUT request** (`TotpPolicyUpdateRequest`):

```json
{ "role": "admin", "required": true }
```

**PUT responses**:

- `200 OK` — updated policy row, same shape as one entry of the GET list.
- `403 Forbidden` — requester is not an admin.
- `422` — unknown role value.

Enforcement (FR-015) has two layers, both implemented:

1. **At login.** For a user in a `required=true` role without `totp_enabled=True`, `POST /api/auth/login` returns the normal `200` full-login body (a usable session, with cookies) plus `"enrollment_required": true` (`TokenResponse.enrollment_required`, default `false`). The frontend routes the user into the mandatory enrollment interstitial.
2. **On every authenticated request.** The session is not useful beyond enrollment: every authenticated dependency (strict and anonymous-friendly variants alike) refuses such a user with `403` and the header `X-TOTP-Enrollment-Required: true`, except for a small allowlist: `/api/auth/me`, `/api/auth/logout`, `/api/auth/2fa/enroll`, `/api/auth/2fa/verify`, `/api/admin/2fa/policy`, `/auth/profile` and `/profile`. The frontend uses the header to send the user to enrollment instead of showing a generic 403.

The original contract obligation ("non-enrolled, policy-required users never receive a usable session without completing enrollment first") is therefore met by the second layer rather than by withholding the session at login.
