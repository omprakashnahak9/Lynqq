# LYNQQ Backend API — Production Documentation

**Version:** 1.0.0
**Base URL (production):** `https://api.lynqq.space`
**Base URL (staging):** `https://staging-api.lynqq.space`
**Base URL (local):** `http://localhost:4000`
**API prefix:** `/api/v1`

> All endpoints are prefixed with `/api/v1`. Authentication uses a `Bearer` JWT in the `Authorization` header unless explicitly marked public. Request/response bodies are `application/json` unless an endpoint says otherwise. Timestamps are ISO-8601 UTC. IDs are UUID v4 strings. Money is a decimal number in the display currency (e.g. `240.00`).

---

## Table of Contents

1. [Conventions](#conventions)
2. [Authentication & Authorization](#authentication--authorization)
3. [Standard Response Envelope](#standard-response-envelope)
4. [Pagination, Filtering & Sorting](#pagination-filtering--sorting)
5. [Error Handling](#error-handling)
6. [Rate Limiting](#rate-limiting)
7. [Health & Readiness](#health--readiness)
8. [Endpoints](#endpoints)
   - [Auth](#auth)
   - [Users & Profiles](#users--profiles)
   - [Experts (Mentors)](#experts-mentors)
   - [Professional Applications](#professional-applications)
   - [Consultations / Bookings](#consultations--bookings)
   - [Messaging](#messaging)
   - [Posts (Feed)](#posts-feed)
   - [Earnings](#earnings-mentor)
   - [Payouts & Withdrawals](#payouts--withdrawals-mentor)
   - [Reviews & Ratings](#reviews--ratings)
   - [Notifications](#notifications)
   - [Admin](#admin)
9. [Data Models](#data-models)
10. [Webhooks](#webhooks)
11. [Security](#security)
12. [Versioning & Deprecation](#versioning--deprecation)
13. [Changelog](#changelog)

---

## Conventions

| Concern | Rule |
|---|---|
| Content-Type | `application/json` for all requests and responses |
| Auth | `Authorization: Bearer <accessToken>`; refresh token in `httpOnly` cookie |
| IDs | MongoDB ObjectId (24-char hex string) |
| Timestamps | ISO-8601 UTC (`2026-11-24T10:30:00Z`) |
| Money | Decimal number in display currency (`240.00`) |
| Booleans | `true` / `false` |
| Enums | Lowercase snake/kebab as documented per field |
| Nullability | Optional fields may be `null` or omitted; required fields are never null |

---

## Authentication & Authorization

### Token lifetimes
- **Access token:** 15 minutes (JWT, HS256), returned in the response body.
- **Refresh token:** 30 days (opaque, 48 random bytes, stored as a SHA-256 hash server-side), set as an `httpOnly`, `Secure`, `SameSite` cookie scoped to `/api/v1/auth`. Rotated on every use; reuse of a rotated token revokes the whole token family.

### Session model
- The SPA keeps the access token in memory only — never `localStorage`.
- The refresh cookie is sent automatically on `/auth/refresh` and `/auth/logout`.
- Password reset or change bumps `tokenVersion` and revokes every refresh token.

### Account protection
- Passwords: bcrypt cost 12 (configurable).
- Login lockout: 10 failed attempts locks the account for 15 minutes (configurable).
- Generic `Incorrect email or password.` for unknown emails and wrong passwords alike.
- Password reset always returns `204`, even for unknown emails.
- Email verification uses single-use 6-digit codes (`/auth/verify-email`); codes expire after 10 minutes, allow at most five attempts, and can be resent after a 60-second cooldown.

### Roles
- `user` — can browse experts, book consultations, message, like/bookmark posts, and comment.
- `mentor` — everything a user can do, plus publish posts, manage bookings, view earnings/payouts, apply as professional.
- `admin` — full access including application review and user management.

Admin access uses the regular authenticated session and is restricted by role. Self-service signup does not allow the `admin` role.

### OAuth providers
`google`, `apple`. Flow: client obtains `idToken` from provider, posts to `/api/v1/auth/oauth/:provider`.

---

## Standard Response Envelope

### Success (single)
```json
{ "data": { ... } }
```

### Success (list)
```json
{
  "data": [ ... ],
  "page": 1,
  "limit": 20,
  "total": 142,
  "hasMore": true
}
```

### Success (mutation with no body)
`204 No Content`.

### Error
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human readable description.",
    "details": { "field": "reason" }
  }
}
```

---

## Pagination, Filtering & Sorting

- `?page=1&limit=20` (default limit 20, max 100).
- Filtering via query params documented per endpoint.
- Sorting via `?sort=field` and `?order=asc|desc` (default `desc` where applicable).
- Cursor-based pagination available on high-volume endpoints via `?cursor=<opaque>&limit=`.

---

## Error Handling

| Code | HTTP | Meaning |
|---|---|---|
| `UNAUTHORIZED` | 401 | Missing or invalid access token |
| `FORBIDDEN` | 403 | Insufficient role/permission |
| `NOT_FOUND` | 404 | Resource not found |
| `VALIDATION_ERROR` | 422 | Invalid input (see `details`) |
| `CONFLICT` | 409 | Duplicate resource (email, slot) |
| `SLOT_UNAVAILABLE` | 409 | Consultation slot already booked |
| `INSUFFICIENT_BALANCE` | 400 | Withdrawal exceeds available balance |
| `RATE_LIMITED` | 429 | Too many requests |
| `ACCOUNT_LOCKED` | 423 | Too many failed logins; try again later |
| `EMAIL_NOT_VERIFIED` | 403 | Email verification required before login |
| `INVALID_TOKEN` | 400 | One-time token or verification code invalid, expired, exhausted, or already used |
| `SERVICE_UNAVAILABLE` | 503 | Optional integration (e.g. Cloudinary) not configured |
| `UPLOAD_FAILED` | 502 | Storage provider rejected the upload |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

All errors include `requestId` in the response header (`X-Request-Id`) for support tracing.

---

## Rate Limiting

- Anonymous: 60 req/min per IP.
- Authenticated: 300 req/min per user.
- Auth endpoints (`/auth/*`): 10 req/min per IP.
- Login: 10 failed attempts per 15 min per IP; signup: 5 per hour per IP; password-reset/verification emails: 3 per 15 min per IP.
- Development relaxes these limits (except account lockout) so local testing is not blocked.
- Headers returned: `RateLimit`, `RateLimit-Policy` (draft-7 format).

---

## Health & Readiness

### `GET /health`
Liveness probe.

**Response 200**
```json
{ "status": "ok", "version": "1.0.0", "uptime": 12345 }
```

### `GET /ready`
Readiness probe (DB + cache connectivity).

**Response 200** `{ "status": "ready" }` / **503** `{ "status": "not_ready" }`.

---

## Endpoints

### Auth

All `/auth/*` responses use the `{ "data": ... }` envelope. Refresh tokens are delivered as an `httpOnly` cookie named `lynqq_rt`; they are never returned in the JSON body.

#### `POST /api/v1/auth/signup`
Create a new account.

**Body**
```json
{ "name": "Alex Morgan", "email": "alex@example.com", "password": "Str0ng!Pass", "role": "user" }
```
`role`: `user` | `mentor` (self-service admin signup is rejected).

Password rules: 8–128 characters, at least one letter and one number.

**Response 201** when `REQUIRE_EMAIL_VERIFICATION=false`: returns a session as shown below.

**Response 202** when verification is required. A 6-digit code is sent to the email address:
```json
{ "data": { "verificationRequired": true, "email": "alex@example.com" } }
```
No access token or refresh cookie is issued until the user verifies the email. The account itself is **not** created at signup: the details are held in a `PendingSignup` record (24-hour TTL) and a `User` is only inserted when the code is verified. Abandoning the flow leaves no unverified account behind.

**Response 201**
```json
{
  "data": {
    "user": {
      "id": "6758f1c2a4b8e91d3c7f0a12",
      "name": "Alex Morgan",
      "email": "alex@example.com",
      "role": "user",
      "provider": "email",
      "title": null,
      "company": null,
      "bio": null,
      "avatarUrl": null,
      "persona": null,
      "industries": [],
      "topics": [],
      "language": null,
      "location": null,
      "onboardingCompleted": false,
      "emailVerified": false,
      "createdAt": "2026-12-02T10:30:00.000Z"
    },
    "accessToken": "eyJ..."
  }
}
```
`Set-Cookie: lynqq_rt=...; HttpOnly; Path=/api/v1/auth; SameSite=Lax; Max-Age=2592000`.

**Errors:** `422 VALIDATION_ERROR`, `409 CONFLICT` (email already registered), `503 SERVICE_UNAVAILABLE` if the pending signup could not be saved or the code could not be delivered. Nothing is written to the users collection in that case, so the user can simply sign up again.

#### `POST /api/v1/auth/login`
**Body** `{ "email", "password" }` → same response shape as signup.

**Errors:** `401 UNAUTHORIZED` (generic message), `423 ACCOUNT_LOCKED`, `403 EMAIL_NOT_VERIFIED` (only when verification is enforced).

#### `POST /api/v1/auth/oauth/:provider`
`provider`: `google` | `apple`. **Body** `{ "idToken": "..." }` → same response shape. (Reserved; not enabled in this build.)

#### `POST /api/v1/auth/refresh`
Reads the `lynqq_rt` cookie (or an optional `{ "refreshToken": "..." }` body field for non-browser clients), rotates it, and returns a fresh access token.

**Response 200**
```json
{ "data": { "user": { "...": "..." }, "accessToken": "eyJ..." } }
```
**Errors:** `401 UNAUTHORIZED` when the token is missing, expired, revoked, or reused.

#### `POST /api/v1/auth/logout`
Revokes the presented refresh token, clears the cookie, and returns **204**. Idempotent; authentication is not required.

#### `GET /api/v1/auth/me`
Auth required. Returns the current `AuthUser` as `{ "data": { "user": { ... } } }`.

#### `POST /api/v1/auth/forgot-password`
**Body** `{ "email" }`. Sends a 30-minute reset link. Always **204**, whether or not the account exists.

#### `POST /api/v1/auth/reset-password`
**Body** `{ "token", "password" }`. Consumes the one-time token, updates the password, revokes all sessions, and returns **204**.

#### `POST /api/v1/auth/verify-email`
**Body** `{ "email": "alex@example.com", "code": "123456" }`. Creates the account from the pending signup (or verifies a legacy unverified account) and returns `{ "data": { "user": { ... }, "accessToken": "..." } }`. The code is single-use, expires after 10 minutes, and allows at most five attempts.

#### `POST /api/v1/auth/resend-verification`
**Body** `{ "email": "alex@example.com" }`. Sends a new code when a pending signup exists and the 60-second cooldown has elapsed. Returns `{ "data": { "status": "sent" } }` or, while the cooldown is still active, `{ "data": { "status": "cooldown", "retryAfterSeconds": 42 } }`. Unknown addresses always return `{ "status": "sent" }` so the endpoint cannot be used to enumerate accounts. Rate limited; responds **503** only when delivery genuinely fails.

---

### Users & Profiles

#### `GET /api/v1/users/:id`
Public profile.

#### `PATCH /api/v1/users/me`
Auth required. Update own profile and onboarding answers.

**Body** (all optional, at least one):
```json
{
  "name": "Alex Morgan",
  "title": "Product Advisor",
  "company": "Stripe",
  "bio": "…",
  "persona": "Entrepreneur / Founder",
  "industries": ["Technology & AI", "Finance & Fintech"],
  "topics": ["Fundraising", "Product Strategy"],
  "language": "English",
  "location": "Bhubaneswar, India"
}
```
- `persona`: up to 60 characters (the "What best describes you?" answer).
- `industries` / `topics`: arrays (max 20 / 30), trimmed and deduplicated.
- `onboardingCompleted` is derived server-side: `true` once persona, at least one industry, and at least one topic are stored. Clients cannot set it.

**Response 200** `{ "data": { "user": { ... } } }`.

#### `POST /api/v1/users/me/avatar`
Auth required. `multipart/form-data` with one `avatar` file (JPEG, PNG, or WebP; 5 MB max).

Uploads to Cloudinary in the `lynqq/profile pictures` folder as `user_<userId>` (512×512 face-cropped, auto quality/format). Replaces the user's previous photo, stores the secure URL in `avatarUrl`, and returns `{ "data": { "user": { ... } } }`.

**Errors:** `400` missing file, `413` over 5 MB, `422` unsupported type, `503 SERVICE_UNAVAILABLE` when Cloudinary credentials are not configured, `429` rate limited (20/hour in production).

#### `GET /api/v1/users/me/sessions`
Auth required. List the current user's booked consultations (paginated).

---

### Experts (Mentors)

#### `GET /api/v1/experts`
List/search experts.

**Query:** `sector`, `verified`, `availableNow`, `isNew`, `q`, `minRate`, `maxRate`, `sort` (`rating`|`rate`|`sessions`), `order` (`asc`|`desc`), `page`, `limit`.

**Response 200**
```json
{
  "data": [ /* Expert */ ],
  "page": 1, "limit": 20, "total": 42, "hasMore": true
}
```

#### `GET /api/v1/experts/:id`
Single expert with full bio & slots.

#### `GET /api/v1/experts/:id/slots`
**Query:** `date=YYYY-MM-DD`. Returns `{ "data": ["Tomorrow · 10:00 AM", ...] }`.

#### `POST /api/v1/experts/:id/favorite`
Auth required. Toggle favorite. **Response** `{ "data": { "favorited": true } }`.

#### `POST /api/v1/experts/:id/reviews`
Auth required. **Body** `{ "rating": 1-5, "text" }`. **Response 201** review.

#### `GET /api/v1/experts/:id/reviews`
Paginated reviews.

---

### Professional Applications

#### `POST /api/v1/applications`
Auth required. Submit the completed six-step application as `multipart/form-data`. The `application` field is a JSON string containing `roleTitle`, `company`, `sector`, `experienceYears`, `hourlyRate`, `expertise[]`, `availabilitySlots[]`, `portfolioUrl`, and `pitch`. Attach files in the `gov_id` and `role_proof` fields; `certifications` is optional. Each file must be a PDF, JPEG, PNG, or WebP no larger than 10 MB. Documents are stored as authenticated Cloudinary assets; configure Cloudinary to enable submissions.

The server derives `headlineRole`, document labels/metadata, status, and submission time. Applications are persisted per user; a second application conflicts until the existing one is withdrawn.

**Response 201** `{ "data": { "application": { ..., "status": "Pending Approval", "submittedAt": "...", "documents": [{ "id": "gov_id", "label": "Government-Issued ID", "required": true, "fileName": "...", "fileSize": "..." }] } } }`. Private storage URLs are never returned to the applicant.

#### `GET /api/v1/applications/me`
Auth required. Returns the applicant's persisted application or 404.

#### `DELETE /api/v1/applications/me`
Auth required. Withdraw and remove the applicant's application record. **Response 204.**

#### `GET /api/v1/applications` (admin; planned)
Not implemented yet. The future endpoint will support a `status` filter and pagination.

#### `PATCH /api/v1/applications/:id` (admin; planned)
Not implemented yet. The future endpoint will accept `{ "status": "Approved" | "Rejected" }`.

---

### Consultations / Bookings

#### `POST /api/v1/consultations`
Auth required. Book a session.

**Body**
```json
{ "expertId": "exp-1", "topic": "Pricing review", "durationMinutes": 30, "slot": "Tomorrow · 10:00 AM" }
```

**Response 201** `ConsultationSession` (`id`, `expertId`, `topic`, `durationMinutes`, `slot`, `price`, `status: "Confirmed"`).

**Errors:** `SLOT_UNAVAILABLE` (409).

#### `GET /api/v1/consultations/:id`
Auth required (owner or mentor).

#### `PATCH /api/v1/consultations/:id`
Auth required. **Body** `{ "slot", "status" }`. Reschedule or cancel.

#### `GET /api/v1/consultations`
Mentor only. Incoming requests. **Query:** `status` (`Pending`|`Confirmed`|`Completed`).

#### `POST /api/v1/consultations/:id/confirm`
Mentor only. Confirm a pending booking.

#### `POST /api/v1/consultations/:id/complete`
Mentor only. Mark completed (triggers earnings entry).

---

### Messaging

#### `GET /api/v1/conversations`
Auth required. List threads for current user (`expertId`, `lastMessage`, `unreadCount`).

#### `GET /api/v1/conversations/:expertId/messages`
Auth required. Paginated messages (`id`, `sender: "me"|"expert"`, `text`, `timestamp`).

#### `POST /api/v1/conversations/:expertId/messages`
Auth required. **Body** `{ "text" }`. **Response 201** message.

#### `POST /api/v1/conversations/:expertId/read`
Auth required. Mark thread read. **Response 204.**

---

### Posts (Feed)

All post endpoints require a signed-in account. The former `/insights` endpoints are replaced by `/posts`.

#### `GET /api/v1/posts`
Cursor-paginated feed. **Query:** `limit` (1–50, default 20), `before` (cursor), `author` (`me` or a user id), `sector`, `saved` (`1`).
**Response** `{ "data": { "items": PublicPost[], "nextCursor": string | null } }`.

#### `GET /api/v1/posts/:id`
Single post with its comments.

#### `POST /api/v1/posts`
Mentor or admin only. Multipart form: `title`, `body`, `sector`, `kind` (`insight` | `video`), optional `image` (JPEG/PNG/WebP, ≤ 6 MB) and `video` (MP4/WebM/MOV, ≤ 60 MB and ≤ 2 minutes, required for `kind=video`). For video posts, `videoPlacement` is `feed` (publish to the home feed, default) or `profile` (add to the mentor profile demo gallery instead of the feed). The server reads the uploaded file's real duration and thumbnail.
**Response 201** `{ "data": { "post": PublicPost } }`.

#### `DELETE /api/v1/posts/:id`
Author or admin only. Removes the Cloudinary image/video when present. **Response 204.**

#### `POST /api/v1/posts/:id/like`
**Response** `{ "data": { "liked": boolean, "likeCount": number } }`.

#### `POST /api/v1/posts/:id/bookmark`
**Response** `{ "data": { "bookmarked": boolean, "bookmarkCount": number } }`.

#### `POST /api/v1/posts/:id/comments`
**Body** `{ "body": string }` (1–1000 chars). **Response 201** `{ "data": { "comment": PublicPostComment } }`.

#### `DELETE /api/v1/posts/:id/comments/:commentId`
Comment author, post author, or admin. **Response 204.**

> `PATCH /api/v1/posts/:id` is not implemented; posts are immutable once published (delete and republish instead).

---

### Consultations (1-on-1 Sessions)

Server-persisted bookings with wallet escrow, a private WebRTC room, automatic recording, and an AI summary. Prices come from the mentor's approved application: 30 minutes is half the hourly rate, 60 minutes is the full rate. The member's wallet is debited when the booking is created and refunded if the mentor declines or the member cancels before the session goes live.

#### `POST /api/v1/consultations`
**Body** `{ "mentorId": ObjectId, "topic": string (2–160), "durationMinutes": 30|60, "scheduledAt": ISO date }`. The time must be at least 5 minutes in the future and must not overlap an active session for either participant. **Response 201** `{ "data": { "consultation": PublicConsultation } }`.

#### `GET /api/v1/consultations`
**Query:** `status`, `scope` (`member` | `mentor`). Defaults to the viewer's role scope. **Response** `{ "data": { "consultations": PublicConsultation[] } }`.

#### `GET /api/v1/consultations/:id`
Participant or admin. **Response** `{ "data": { "consultation": PublicConsultation } }`.

#### `POST /api/v1/consultations/:id/accept`
Mentor only. Moves a `pending` booking to `accepted`. **Response** `{ "data": { "consultation": PublicConsultation } }`.

#### `POST /api/v1/consultations/:id/decline`
Mentor only. Refunds the member and marks the booking `declined`.

#### `POST /api/v1/consultations/:id/cancel`
Participant or admin. Refunds the member while the booking is `pending` or `accepted`. **Body** `{ "reason"?: string }`.

#### `POST /api/v1/consultations/:id/complete`
Mentor only. Ends a live session, credits the mentor's wallet with the session fee, and stops the recorder.

#### `POST /api/v1/consultations/:id/join`
Participant only. Opens the WebRTC room during the join window (`MEETING_JOIN_EARLY_MINUTES` before to `MEETING_JOIN_LATE_MINUTES` after), marks the session `in_progress`, and starts the recording agent on the first join. **Response** `{ "data": { "consultation", "roomId", "iceServers", "recorder" } }`.

#### `GET /api/v1/consultations/:id/recording?t=<mediaToken>`
Participant only. Streams the private local recording with HTTP range support. The short-lived media token is issued inside `PublicConsultation.recording.url`; the long-lived access token is never placed in a media URL.

#### `POST /api/v1/consultations/:id/recording`
Recording agent only, using a recorder-scoped JWT. Multipart form: `recording` (WebM/MP4), `durationSeconds`, `mimeType`. Stores the full session, marks it `ready`, and queues the Gemini summary.

#### `POST /api/v1/consultations/:id/recording/start`
Admin only. Re-launches the recording agent for a live session.

**Meeting realtime:** Socket.IO on the same origin, authenticated with the member's access token and `consultationId`, or with a recorder token from the agent. Events: `peers`, `peer-joined`, `peer-left`, `signal` (SDP/ICE), `recording-state`, `stop-recording`, `meeting-ended`.

**Recording & privacy:** the agent joins every call as a read-only participant, composites both feeds to a canvas, and uploads the whole WebM as a backup. Anti-recording measures are deterrence and traceability only: in-room watermarks, a blackout when the tab loses focus, blocked downloads, and participant-scoped playback. Operating-system or hardware screen capture cannot be blocked by a browser.

---

### Earnings (Mentor)

#### `GET /api/v1/earnings/summary`
Mentor only. **Query:** `month=YYYY-MM`.
**Response** `{ "data": { "total": number, "byCategory": [{ "category", "amount" }], "month": "YYYY-MM" } }`.

#### `GET /api/v1/earnings/entries`
Mentor only. **Query:** `month`, `category`, `page`, `limit`. Paginated `EarningsEntryItem[]`.

#### `GET /api/v1/earnings/months`
Mentor only. **Response** `{ "data": ["2026-11", "2026-10", ...] }`.

---

### Payouts & Withdrawals (Mentor)

#### `GET /api/v1/payouts/balance`
Mentor only. **Response** `{ "data": { "availableBalance": number } }`.

#### `GET /api/v1/payouts/methods`
Mentor only. **Response** `{ "data": [WithdrawPayoutMethod] }`.

#### `POST /api/v1/payouts/methods`
Mentor only. **Body** `{ "kind": "bank"|"card"|"wallet", "label", "details" }`. **Response 201.**

#### `DELETE /api/v1/payouts/methods/:id`
Mentor only. **Response 204.**

#### `POST /api/v1/payouts/withdraw`
Mentor only. **Body** `{ "amount": number, "methodId": string }`.

**Response 200** `WithdrawResult`:
```json
// success
{ "data": { "status": "success", "amount": 500, "method": {...}, "referenceId": "wd_abc", "timestamp": "...", "remainingBalance": 1200 } }
// failure
{ "data": { "status": "failure", "amount": 500, "reason": "Insufficient balance" } }
```

**Errors:** `INSUFFICIENT_BALANCE` (400).

#### `GET /api/v1/payouts/history`
Mentor only. Paginated `PayoutTransaction[]` (`type`: session|withdrawal, `title`, `subtitle`, `amount`, `date`, `status`).

---

### Reviews & Ratings

#### `POST /api/v1/experts/:id/reviews`
Auth required. **Body** `{ "rating": 1-5, "text" }`. **Response 201.**

#### `GET /api/v1/experts/:id/reviews`
Paginated reviews.

---

### Notifications

#### `GET /api/v1/notifications`
Auth required. Paginated list.

#### `POST /api/v1/notifications/:id/read`
Auth required. **Response 204.**

#### `POST /api/v1/notifications/read-all`
Auth required. **Response 204.**

---

### Admin

#### `GET /api/v1/admin/users`
Admin only. Returns paginated user details without credentials.

**Query:** `page` (default 1), `limit` (default 50, maximum 100).

#### `GET /api/v1/admin/overview`
Admin only. Returns total users, total applications, and application counts by status.

#### `GET /api/v1/admin/applications`
Admin only. Returns paginated professional applications with applicant details and document metadata.

**Query:** `page`, `limit`, optional `status` (`Pending Approval`, `Approved`, or `Rejected`).

#### `GET /api/v1/admin/applications/:id/documents/:documentId`
Admin only. Returns a signed, five-minute URL for a private application document. By default the URL renders inline (for the dashboard preview overlay); append `?download=1` to get an `attachment` URL that saves the file.

#### `PATCH /api/v1/admin/applications/:id`
Admin only. Review a pending application.

**Body:** `{ "status": "Approved" | "Rejected" }`. An approved applicant's account is promoted to the `mentor` role. Reviewed applications cannot be changed through this endpoint.

#### `GET /api/v1/admin/experts/pending`
Admin only. Pending expert applications.

#### `POST /api/v1/admin/experts/:id/verify`
Admin only. **Response** `{ "data": { "expert": { ..., "verified": true } } }`.

---

## Data Models

Canonical TypeScript interfaces live in the frontend; reproduced here for backend contract.

### `Expert`
```ts
{
  id: string; name: string; firstName: string; initials: string;
  accentBg: string; portraitVariant: 'elena'|'marcus'|'nadia'|'david'|'claire';
  role: string; company: string;
  sector: 'Product & AI' | 'Venture' | 'Design' | 'Growth';
  verified: boolean; isNew?: boolean; availableNow?: boolean;
  ratePerHour: number; sessionsCompleted: number; rating: string;
  bio: string; expertise: string[]; availableSlots: string[];
}
```

### `AuthUser`
```ts
{ name: string; email: string; provider: 'email'|'google'|'apple'; role: 'user'|'mentor'; title?: string; company?: string; }
```

### `ConsultationSession`
```ts
{ id: string; expertId: string; topic: string; durationMinutes: 30|60; slot: string; price: number; status: 'Confirmed'|'Completed'; }
```

### `PublicPost`
```ts
{ id: string; kind: 'insight'|'video'; title: string; body: string; sector: Sector; imageUrl: string | null; videoPlacement: 'feed'|'profile'; videoUrl: string | null; videoThumbnailUrl: string | null; videoDuration: string | null; author: PublicPostAuthor; likeCount: number; commentCount: number; liked: boolean; bookmarked: boolean; isMine: boolean; comments: PublicPostComment[]; createdAt: string; }
```

### `PublicPostAuthor`
```ts
{ id: string; name: string; title: string | null; company: string | null; bio: string | null; avatarUrl: string | null; roleTitle: string; headlineRole: string; sector: Sector; experienceYears: string; hourlyRate: number; expertise: string[]; availabilitySlots: string[]; verified: boolean; }
```

### `PublicPostComment`
```ts
{ id: string; body: string; createdAt: string; author: { id: string; name: string; avatarUrl: string | null }; }
```

### `MessageItem` / `ConversationThread`
```ts
MessageItem: { id: string; sender: 'me'|'expert'; text: string; timestamp: string; }
ConversationThread: { expertId: string; messages: MessageItem[]; }
```

### `ProfessionalApplication`
```ts
{ roleTitle: string; company: string; headlineRole: string; sector: Sector; experienceYears: string; hourlyRate: number; expertise: string[]; availabilitySlots: string[]; portfolioUrl: string; pitch: string; documents: UploadedApplicationDocument[]; status: 'Pending Approval'; submittedAt: string; }
```

### `UploadedApplicationDocument`
```ts
{ id: 'gov_id'|'role_proof'|'certifications'; label: string; required: boolean; fileName: string; fileSize: string; }
```

### `WithdrawPayoutMethod`
```ts
{ id: string; kind: 'bank'|'card'|'wallet'; label: string; eta: string; custom?: boolean; }
```

### `WithdrawResult`
```ts
// success
{ status: 'success'; amount: number; method: WithdrawPayoutMethod; referenceId: string; timestamp: string; remainingBalance: number; }
// failure
{ status: 'failure'; amount: number; method?: WithdrawPayoutMethod; reason: string; }
```

### `EarningsEntryItem`
```ts
{ id: string; category: 'sessions'|'retainers'|'reviews'|'workshops'|'audits'|'bonuses'; categoryLabel: string; description: string; amount: number; date: string; }
```

### `PayoutTransaction`
```ts
{ id: string; type: 'session'|'withdrawal'; title: string; subtitle: string; amount: number; date: string; status: 'Settled'|'Processing'|'Completed'; }
```

### `PayoutMethod`
```ts
{ id: string; kind: 'bank'|'card'|'wallet'; label: string; eta: string; custom?: boolean; }
```

### `ClientRequest`
```ts
{ id: string; clientName: string; clientInitials: string; clientRole: string; topic: string; slot: string; durationMinutes: 30|60; fee: number; status: 'Pending'|'Confirmed'|'Completed'; }
```

### `ClientThread` / `ClientMessageItem`
```ts
ClientMessageItem: { id: string; sender: 'me'|'client'; text: string; timestamp: string; }
ClientThread: { clientId: string; clientName: string; clientInitials: string; clientRole: string; messages: ClientMessageItem[]; }
```

---

## Webhooks

Outbound webhooks (HMAC-signed via `X-LYNQQ-Signature`) for integrations:

| Event | Payload |
|---|---|
| `consultation.created` | ConsultationSession |
| `consultation.confirmed` | ConsultationSession |
| `consultation.completed` | ConsultationSession |
| `application.submitted` | ProfessionalApplication |
| `application.approved` | ProfessionalApplication |
| `payout.completed` | PayoutTransaction |
| `payout.failed` | PayoutTransaction |

Webhook endpoints are configured per partner in the admin console. Retries: 3 attempts with exponential backoff.

---

## Security

- **Transport:** HTTPS only in production; HSTS enabled (1 year, preload).
- **Headers:** Helmet with a deny-by-default CSP, `nosniff`, frame denial, no-referrer policy.
- **Auth:** HS256 access JWT (15 min) + opaque refresh tokens (30 days) stored as SHA-256 hashes, rotated on every refresh with family-wide revocation on reuse.
- **Cookies:** refresh cookie is `httpOnly`, `Secure` in production, `SameSite` configurable (default `Lax`), scoped to `/api/v1/auth`.
- **CSRF:** Origin allowlist checked on state-changing auth routes; access token travels in the `Authorization` header, not a cookie.
- **Passwords:** bcrypt (cost 12 by default). Password reset bumps `tokenVersion` and revokes all sessions.
- **Brute force:** per-IP rate limits plus per-account lockout after 10 failed logins.
- **Enumeration:** generic login errors; password reset always returns 204.
- **Input validation:** Zod schemas on every endpoint, `.strict()` objects; `$`/dotted keys rejected before queries (NoSQL injection and prototype pollution).
- **Rate limiting:** global, auth, login, signup, and email limiters (see Rate Limiting).
- **CORS:** credentials enabled only for allowlisted origins.
- **Body limits:** JSON bodies capped at 32 KB.
- **Logging:** Pino with token/cookie/password redaction and a request ID on every response.
- **Secrets:** loaded from environment; `.env` is gitignored and never committed.

---

## Versioning & Deprecation

- Path-based versioning: `/api/v1`, `/api/v2`.
- Minor additive changes (new fields, new endpoints) do not bump version.
- Breaking changes bump the major version; old version supported for 6 months with `Deprecation` + `Sunset` headers.
- Changelog published at `/api/v1/changelog`.

---

## Changelog

### 1.0.0 (2026-11-24)
- Initial production API specification.
- Endpoints for auth, users, experts, applications, consultations, messaging, posts, earnings, payouts, reviews, notifications, admin.
- Standard response envelope, pagination, error codes, rate limiting.

---

*Maintained alongside the LYNQQ frontend. Endpoints marked as planned are not yet implemented.*