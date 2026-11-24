# LINK Backend API — Production Documentation

**Version:** 1.0.0
**Base URL (production):** `https://api.link.app`
**Base URL (staging):** `https://staging-api.link.app`
**Base URL (local):** `http://localhost:4000`
**API prefix:** `/api/v1`

> All endpoints are prefixed with `/api/v1`. Authentication uses a `Bearer` JWT in the `Authorization` header unless explicitly marked public. All request/response bodies are `application/json`. Timestamps are ISO-8601 UTC. IDs are UUID v4 strings. Money is a decimal number in the display currency (e.g. `240.00`).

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
   - [Insights (Feed)](#insights-feed)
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
| Auth | `Authorization: Bearer <accessToken>` |
| IDs | UUID v4 strings |
| Timestamps | ISO-8601 UTC (`2026-11-24T10:30:00Z`) |
| Money | Decimal number in display currency (`240.00`) |
| Booleans | `true` / `false` |
| Enums | Lowercase snake/kebab as documented per field |
| Nullability | Optional fields may be `null` or omitted; required fields are never null |

---

## Authentication & Authorization

### Token lifetimes
- **Access token:** 15 minutes (JWT, HS256).
- **Refresh token:** 30 days (opaque, stored hashed server-side).

### Roles
- `user` — can browse experts, book consultations, message, like/bookmark insights.
- `mentor` — everything a user can do, plus publish insights, manage bookings, view earnings/payouts, apply as professional.
- `admin` — full access including application review and user management.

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
| `INTERNAL_ERROR` | 500 | Unexpected server error |

All errors include `requestId` in the response header (`X-Request-Id`) for support tracing.

---

## Rate Limiting

- Anonymous: 60 req/min per IP.
- Authenticated: 300 req/min per user.
- Auth endpoints (`/auth/*`): 10 req/min per IP.
- Headers returned: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.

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

#### `POST /api/v1/auth/signup`
Create a new account.

**Body**
```json
{ "name": "Alex Morgan", "email": "alex@example.com", "password": "Str0ng!Pass", "role": "user" }
```
`role`: `user` | `mentor`.

**Response 201**
```json
{
  "data": {
    "user": { "id": "uuid", "name": "Alex Morgan", "email": "alex@example.com", "role": "user", "title": null, "company": null },
    "accessToken": "eyJ...",
    "refreshToken": "opaque..."
  }
}
```

#### `POST /api/v1/auth/login`
**Body** `{ "email", "password" }` → same response shape as signup.

#### `POST /api/v1/auth/oauth/:provider`
`provider`: `google` | `apple`.
**Body** `{ "idToken": "..." }` → same response shape.

#### `POST /api/v1/auth/forgot-password`
**Body** `{ "email" }`. Sends reset link. **Response 204.**

#### `POST /api/v1/auth/refresh`
**Body** `{ "refreshToken" }` → `{ "data": { "accessToken": "..." } }`.

#### `POST /api/v1/auth/logout`
Auth required. Revokes refresh token. **Response 204.**

#### `GET /api/v1/auth/me`
Auth required. Returns current `AuthUser`.

---

### Users & Profiles

#### `GET /api/v1/users/:id`
Public profile.

#### `PATCH /api/v1/users/me`
Auth required. Update own profile.

**Body** (all optional): `{ "name", "title", "company", "bio", "avatarUrl" }`.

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
Auth required. Submit application to become a mentor.

**Body:** `ProfessionalApplication` (`roleTitle`, `company`, `headlineRole`, `sector`, `experienceYears`, `hourlyRate`, `expertise[]`, `availabilitySlots[]`, `portfolioUrl`, `pitch`, `documents[]`).

**Response 201** `{ "data": { "application": { ..., "status": "Pending Approval", "submittedAt": "..." } } }`.

#### `GET /api/v1/applications/me`
Auth required. Own application or 404.

#### `DELETE /api/v1/applications/me`
Auth required. Withdraw. **Response 204.**

#### `GET /api/v1/applications` (admin)
**Query:** `status` filter. Paginated.

#### `PATCH /api/v1/applications/:id` (admin)
**Body** `{ "status": "Approved" | "Rejected" }`.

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

### Insights (Feed)

#### `GET /api/v1/insights`
Feed. **Query:** `sector`, `expertId`, `page`, `limit`.

#### `GET /api/v1/insights/:id`
Single insight with comments.

#### `POST /api/v1/insights`
Mentor only. Create insight.
**Body:** `title`, `excerpt`, `sector`, `readTime`, `mediaVariant?`, `mediaTitle?`, `mediaSubtitle?`.

#### `PATCH /api/v1/insights/:id`
Author only. Update.

#### `DELETE /api/v1/insights/:id`
Author only. **Response 204.**

#### `POST /api/v1/insights/:id/like`
Auth required. **Response** `{ "data": { "liked": bool, "likes": number } }`.

#### `POST /api/v1/insights/:id/bookmark`
Auth required. **Response** `{ "data": { "bookmarked": bool } }`.

#### `POST /api/v1/insights/:id/comments`
Auth required. **Body** `{ "text" }`. **Response 201** `PostComment`.

#### `DELETE /api/v1/insights/:id/comments/:commentId`
Auth required (author). **Response 204.**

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
Admin only. Paginated users.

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

### `InsightPost`
```ts
{ id: string; expertId: string; title: string; excerpt: string; sector: Sector; publishedAt: string; timeLabel: string; readTime: string; likes: number; liked: boolean; bookmarked: boolean; mediaVariant?: 'product-ui'|'venture-deck'|'design-system'; mediaTitle?: string; mediaSubtitle?: string; comments: PostComment[]; }
```

### `PostComment`
```ts
{ id: string; author: string; timeAgo: string; text: string; }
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

Outbound webhooks (HMAC-signed via `X-LINK-Signature`) for integrations:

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

- **Transport:** HTTPS only in production; HSTS enabled.
- **Auth:** JWT (HS256) access + opaque refresh tokens; refresh rotation on use.
- **Passwords:** bcrypt (cost 12).
- **Input validation:** Zod schemas on all endpoints; reject unknown fields.
- **Rate limiting:** see Rate Limiting section.
- **CORS:** allowlist of frontend origins only.
- **File uploads:** size/type validated; stored in object storage, not served directly.
- **PII:** logs scrubbed of tokens/passwords; audit log for admin actions.
- **Secrets:** loaded from environment; never committed.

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
- Endpoints for auth, users, experts, applications, consultations, messaging, insights, earnings, payouts, reviews, notifications, admin.
- Standard response envelope, pagination, error codes, rate limiting.

---

*Maintained alongside the LINK frontend. Backend implementation in progress. See `backend/API.md` companion and `apidoc/` for generated HTML docs.*