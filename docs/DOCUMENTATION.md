# LYNQQ — Expert Mentorship Network
## Complete Project Documentation

**Version:** 1.0.0
**Last updated:** 2026-11-24
**Repository:** https://github.com/omprakashnahak9/LYNQQ.git

---

## 1. Project Overview

LYNQQ is an expert mentorship network PWA that connects users with verified professionals, founders, advisors, and industry experts for insights, messaging, and 1-on-1 consultations.

### 1.1 Key Features

- **Expert discovery** — browse/search verified experts by sector (Product & AI, Venture, Design, Growth), rating, rate, availability.
- **Consultations** — book 30/60-min 1-on-1 sessions with available slots; confirm/complete lifecycle.
- **Messaging** — threaded conversations between users and experts.
- **Posts feed** — expert-published insights and demo videos with likes, bookmarks, and comments.
- **Mentor workspace** — dashboard for mentors: requests, earnings, payouts, content publishing.
- **Earnings & payouts** - category breakdown, monthly history, withdrawal to bank/card/wallet (Razorpay).
- **Professional applications** — apply to become a mentor with document uploads.
- **PWA** — installable, offline-capable, edge-to-edge theming on Android/iOS.

### 1.2 Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, Tailwind CSS 4, TypeScript |
| PWA | vite-plugin-pwa (Workbox), service worker, manifest |
| Animations | motion (Framer Motion) |
| Icons | lucide-react |
| Location search | Generated from `countries-states-cities` (MIT): 250 countries, 4,874 states, ~146k cities, split per country and lazy-loaded |
| Backend | Node.js 20+, Express 4, TypeScript, Mongoose |
| Auth | JWT HS256 access + opaque rotating refresh cookie, bcrypt, Zod |
| Validation | Zod (strict schemas on every endpoint) |
| Logging | Pino + pino-http (redacted, request IDs) |
| Database | MongoDB |
| Cache | Redis |
| Image Storage | Cloudinary |
| AI | Google Gemini |
| Payments | Razorpay |
| Hosting | Vercel/Netlify (frontend), Railway/Render (backend) |

### 1.3 Repository Structure

```
lynqq/
├── frontend/          # React + Vite PWA (deploy independently)
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── index.html
│   ├── .env.example
│   ├── public/        # PWA icons + assets
│   └── src/           # React components, hooks, data
├── backend/           # Express API (deploy independently)
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── index.ts          # bootstrap, graceful shutdown
│   │   ├── app.ts            # middleware chain + routes
│   │   ├── config/           # env (Zod), MongoDB, Pino
│   │   ├── models/           # User, PendingSignup, RefreshToken, OneTimeToken
│   │   ├── controllers/      # HTTP layer
│   │   ├── services/         # auth, tokens, email
│   │   ├── middleware/       # auth, validation, rate limits, errors
│   │   ├── routes/           # /api/v1
│   │   ├── validators/       # Zod request schemas
│   │   └── utils/
│   ├── tests/                # Node test runner + supertest + in-memory MongoDB
│   └── README.md
├── docs/              # Documentation
│   ├── API.md         # Authoritative API specification
│   └── DOCUMENTATION.md  # This consolidated document
├── .gitignore
├── README.md
├── LICENSE
└── DOCUMENTATION.md   # This file
```

---

## 2. Architecture

### 2.1 High-Level Overview

```mermaid
flowchart LR
    subgraph Client["Client (PWA)"]
        FE[React 19 + Vite 8<br/>Tailwind 4 PWA]
        SW[Service Worker<br/>Workbox]
        FE --> SW
    end
    subgraph Backend["Backend (Node/Express)"]
        API[Express API<br/>/api/v1]
        AUTH[Auth Middleware<br/>JWT]
        CTRL[Controllers]
        SVC[Services]
        API --> AUTH --> CTRL --> SVC
    end
    subgraph Data["Data Layer"]
        DB[(MongoDB)]
        CACHE[(Redis Cache)]
    end
    subgraph External["External Services"]
        GEMINI[Google Gemini AI]
        RAZORPAY[Razorpay]
        OAUTH[Google / Apple OAuth]
        CLOUD[Cloudinary Image Storage]
    end
    FE -- HTTPS/JSON --> API
    SVC --> DB
    SVC --> CACHE
    SVC --> GEMINI
    SVC --> RAZORPAY
    AUTH --> OAUTH
```

### 2.2 Frontend Screen Flow

```mermaid
flowchart TD
    W[WelcomeOnboarding] --> A[AuthScreen]
    A -->|new account| O[PostSignupOnboarding]
    A -->|existing| WS{role?}
    O --> WS
    WS -->|user| LW[LynqqWorkspace]
    WS -->|mentor| MW[MentorWorkspace]
    LW --> Apply[ApplyProfessionalScreen]
    MW --> Earn[EarningsScreen]
    MW --> With[WithdrawScreen]
    MW --> Acct[AccountsScreen]
```

### 2.3 Booking Flow (Sequence)

```mermaid
sequenceDiagram
    participant U as User (PWA)
    participant API as Backend API
    participant E as Expert (Mentor)
    participant DB as Database
    U->>API: GET /experts?sector=...
    API->>DB: query experts
    DB-->>API: list
    API-->>U: experts[]
    U->>API: GET /experts/:id/slots
    API-->>U: available slots
    U->>API: POST /consultations
    API->>DB: create booking (Confirmed)
    API-->>U: ConsultationSession
    API-->>E: notify new request
    E->>API: POST /consultations/:id/confirm
    E->>API: POST /consultations/:id/complete
    API->>DB: create EarningsEntry (session)
```

### 2.4 Earnings & Withdrawal Flow

```mermaid
flowchart TD
    S[Completed Session] --> E[Earnings Entry created]
    E --> Bal[Available Balance updated]
    Bal --> W[WithdrawScreen]
    W --> M{Select Method}
    M --> Bank[Bank ACH]
    M --> Card[Card]
    M --> Wallet[Razorpay]
    W --> P[POST /payouts/withdraw]
    P --> V{Balance OK?}
    V -- No --> Fail[Failure response]
    V -- Yes --> Proc[Processing]
    Proc --> Hist[PayoutTransaction recorded]
    Proc --> Razorpay[Razorpay transfer]
    Razorpay --> Settled[Settled]
```

### 2.5 Data Model (MongoDB collections)

```mermaid
erDiagram
    USERS ||--o{ CONSULTATIONS : "books (ref)"
    USERS ||--o{ CONVERSATIONS : "owns (embedded messages[])"
    USERS ||--o{ INSIGHTS : "authors (ref)"
    USERS ||--o{ EARNINGS : "earns (embedded array)"
    USERS ||--o{ PAYOUT_METHODS : "has (embedded array)"
    USERS ||--o{ PAYOUT_TRANSACTIONS : "has (embedded array)"
    USERS ||--o{ APPLICATIONS : "submits (ref)"
    USERS ||--o{ REVIEWS : "writes (ref)"
    USERS ||--o{ FAVORITES : "favorites (embedded array)"
    EXPERTS ||--o{ CONSULTATIONS : "hosts (ref)"
    EXPERTS ||--o{ INSIGHTS : "publishes (ref)"
    EXPERTS ||--o{ SLOTS : "offers (embedded array)"
    CONSULTATIONS ||--o{ EARNINGS : "generates (ref)"
    INSIGHTS ||--o{ COMMENTS : "has (embedded array)"
    FAVORITES }o--|| EXPERTS : "targets (ref)"
```

### 2.6 Authentication Flow

```mermaid
sequenceDiagram
    participant C as Client (SPA/PWA)
    participant A as Auth API
    participant DB as MongoDB
    C->>A: POST /auth/signup or /login
    A->>DB: verify bcrypt hash / create user
    A-->>C: accessToken (body) + refresh cookie (httpOnly)
    C->>A: GET /auth/me (Bearer token)
    A-->>C: AuthUser
    Note over C,A: Access token expires after 15 min
    C->>A: POST /auth/refresh (cookie)
    A->>DB: validate + rotate hashed refresh token
    A-->>C: new accessToken + rotated cookie
    C->>A: POST /auth/logout
    A->>DB: revoke refresh token
    A-->>C: 204 + cleared cookie
```

The SPA keeps the access token in memory only. On load it calls `/auth/refresh`; a valid cookie restores the session, otherwise the user is anonymous. Reusing an already-rotated refresh token revokes the whole token family (theft detection). Password reset bumps `tokenVersion`, invalidating all access tokens and refresh sessions.

---

## 3. API Reference

Base URL: `https://api.lynqq.space` (prod) / `http://localhost:4000` (local). All endpoints prefixed with `/api/v1`.

### 3.1 Conventions

- **Auth:** `Authorization: Bearer <accessToken>`; refresh token in an `httpOnly` cookie (access 15 min, refresh 30 days).
- **Content-Type:** `application/json`.
- **Errors:** `{ "error": { "code", "message", "details", "requestId" } }`.
- **Pagination:** `?page=1&limit=20` → `{ "data", "page", "limit", "total", "hasMore" }`.
- **IDs:** MongoDB ObjectId. **Timestamps:** ISO-8601 UTC. **Money:** decimal in display currency.

### 3.2 Health

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Liveness probe → `{ status: "ok" }` |
| GET | `/ready` | Readiness probe (DB + cache) |

### 3.3 Authentication

| Method | Path | Description | Auth |
|---|---|---|---|
| POST | `/api/v1/auth/signup` | Create account | Public |
| POST | `/api/v1/auth/login` | Login | Public |
| POST | `/api/v1/auth/oauth/:provider` | OAuth (google/apple) — reserved | Public |
| POST | `/api/v1/auth/forgot-password` | Send reset link (always 204) | Public |
| POST | `/api/v1/auth/reset-password` | Consume reset token, set new password | Public |
| POST | `/api/v1/auth/verify-email` | Verify email with a single-use 6-digit code | Public, rate-limited |
| POST | `/api/v1/auth/refresh` | Rotate refresh cookie, issue access token | Cookie |
| POST | `/api/v1/auth/logout` | Revoke refresh token, clear cookie | Cookie |
| GET | `/api/v1/auth/me` | Current user | Yes |
| POST | `/api/v1/auth/resend-verification` | Resend verification code | Public, rate-limited |
| PATCH | `/api/v1/users/me` | Update profile + onboarding answers | Yes |
| POST | `/api/v1/users/me/avatar` | Upload profile photo to Cloudinary | Yes |

Auth hardening: bcrypt cost 12, 10-attempt account lockout, generic login errors, hashed single-use reset/verification tokens, and refresh-token reuse detection.

### 3.4 Users & Profiles

| Method | Path | Description | Auth |
|---|---|---|---|
| GET | `/api/v1/users/:id` | Public profile | Public |
| PATCH | `/api/v1/users/me` | Update own profile | Yes |
| GET | `/api/v1/users/me/sessions` | My booked consultations | Yes |

### 3.5 Experts (Mentors)

| Method | Path | Description | Auth |
|---|---|---|---|
| GET | `/api/v1/experts` | List/search (sector, verified, availableNow, q, rate, sort, pagination) | Public |
| GET | `/api/v1/experts/:id` | Single expert | Public |
| GET | `/api/v1/experts/:id/slots?date=` | Available slots | Public |
| POST | `/api/v1/experts/:id/favorite` | Toggle favorite | Yes |
| POST | `/api/v1/experts/:id/reviews` | Create review | Yes |
| GET | `/api/v1/experts/:id/reviews` | List reviews | Public |

### 3.6 Professional Applications

| Method | Path | Description | Auth |
|---|---|---|---|
| POST | `/api/v1/applications` | Submit application | Yes |
| GET | `/api/v1/applications/me` | Own application | Yes |
| DELETE | `/api/v1/applications/me` | Withdraw application | Yes |
| GET | `/api/v1/applications` | List all (admin, ?status) | Admin |
| PATCH | `/api/v1/applications/:id` | Update status (admin) | Admin |

### 3.7 Consultations / Bookings

| Method | Path | Description | Auth |
|---|---|---|---|
| POST | `/api/v1/consultations` | Book session | Yes |
| GET | `/api/v1/consultations/:id` | Get consultation | Yes |
| PATCH | `/api/v1/consultations/:id` | Reschedule/cancel | Yes |
| GET | `/api/v1/consultations` | Mentor's requests (?status) | Mentor |
| POST | `/api/v1/consultations/:id/confirm` | Confirm booking | Mentor |
| POST | `/api/v1/consultations/:id/complete` | Mark completed | Mentor |

### 3.8 Messaging

| Method | Path | Description | Auth |
|---|---|---|---|
| GET | `/api/v1/conversations` | List threads | Yes |
| GET | `/api/v1/conversations/:expertId/messages` | Paginated messages | Yes |
| POST | `/api/v1/conversations/:expertId/messages` | Send message | Yes |
| POST | `/api/v1/conversations/:expertId/read` | Mark read | Yes |

### 3.9 Posts (Feed)

| Method | Path | Description | Auth |
|---|---|---|---|
| GET | `/api/v1/posts` | Feed (?limit, ?before, ?author, ?sector, ?saved) | Yes |
| GET | `/api/v1/posts/:id` | Single post + comments | Yes |
| POST | `/api/v1/posts` | Create post (multipart image optional) | Mentor / Admin |
| DELETE | `/api/v1/posts/:id` | Delete post | Author / Admin |
| POST | `/api/v1/posts/:id/like` | Like/unlike | Yes |
| POST | `/api/v1/posts/:id/bookmark` | Bookmark/unbookmark | Yes |
| POST | `/api/v1/posts/:id/comments` | Add comment | Yes |
| DELETE | `/api/v1/posts/:id/comments/:commentId` | Delete comment | Comment author / Post author / Admin |

### 3.10 Earnings (Mentor)

| Method | Path | Description | Auth |
|---|---|---|---|
| GET | `/api/v1/earnings/summary?month=` | Total + by category | Mentor |
| GET | `/api/v1/earnings/entries` | Paginated entries | Mentor |
| GET | `/api/v1/earnings/months` | Months with data | Mentor |

### 3.11 Payouts & Withdrawals (Mentor)

| Method | Path | Description | Auth |
|---|---|---|---|
| GET | `/api/v1/payouts/balance` | Available balance | Mentor |
| GET | `/api/v1/payouts/methods` | List payout methods | Mentor |
| POST | `/api/v1/payouts/methods` | Add method | Mentor |
| DELETE | `/api/v1/payouts/methods/:id` | Remove method | Mentor |
| POST | `/api/v1/payouts/withdraw` | Withdraw funds | Mentor |
| GET | `/api/v1/payouts/history` | Payout history (paginated) | Mentor |

### 3.12 Notifications

| Method | Path | Description | Auth |
|---|---|---|---|
| GET | `/api/v1/notifications` | List | Yes |
| POST | `/api/v1/notifications/:id/read` | Mark read | Yes |
| POST | `/api/v1/notifications/read-all` | Mark all read | Yes |

### 3.13 Admin

| Method | Path | Description | Auth |
|---|---|---|---|
| GET | `/api/v1/admin/users` | List users | Admin |
| GET | `/api/v1/admin/experts/pending` | Pending applications | Admin |
| POST | `/api/v1/admin/experts/:id/verify` | Verify expert | Admin |

### 3.14 Error Codes

| Code | HTTP | Meaning |
|---|---|---|
| `UNAUTHORIZED` | 401 | Missing/invalid token |
| `FORBIDDEN` | 403 | Insufficient role/permission |
| `NOT_FOUND` | 404 | Resource not found |
| `VALIDATION_ERROR` | 422 | Invalid input |
| `CONFLICT` | 409 | Duplicate (email, slot) |
| `SLOT_UNAVAILABLE` | 409 | Slot already booked |
| `INSUFFICIENT_BALANCE` | 400 | Withdrawal exceeds balance |
| `RATE_LIMITED` | 429 | Too many requests |
| `ACCOUNT_LOCKED` | 423 | Too many failed logins |
| `EMAIL_NOT_VERIFIED` | 403 | Verification required before login |
| `INVALID_TOKEN` | 400 | One-time link invalid, expired, or used |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

---

## 4. Data Models

See `frontend/src/data/lynqqCatalog.ts` and component interfaces for canonical shapes. Key entities:

- **Expert:** id, name, firstName, initials, role, company, sector, verified, isNew, availableNow, ratePerHour, sessionsCompleted, rating, bio, expertise[], availableSlots[]
- **AuthUser:** id?, name, email, provider (email/google/apple), role (user/mentor), title?, company?, bio?, avatarUrl?, persona?, industries[]?, topics[]?, language?, location?, onboardingCompleted?, emailVerified?
- **User (MongoDB):** name, email (unique, lowercase), passwordHash (bcrypt, select:false), provider, role, title, company, bio, avatarUrl (Cloudinary URL), persona, industries[], topics[], language, location, onboardingCompleted, emailVerified, failedLoginAttempts, lockedUntil, lastLoginAt, tokenVersion, timestamps
- **PendingSignup:** name, email (unique), passwordHash, role, codeHash, codeSalt, attempts, codeExpiresAt, lastSentAt, expiresAt (TTL). Signup is held here and the User document is only created after the emailed code is verified, so abandoned signups leave no unverified account.
- **Location field:** optional Country → State/Region → City selectors with the full hierarchy (250 countries, 4,874 states, ~146k cities; India has 37 states and 3,856 cities). Data is generated by `npm run generate:locations` from the MIT `countries-states-cities` dataset into `frontend/public/locations/` and fetched lazily per country — no maps SDK, API key or geocoding service. The value is stored as `City, State, Country` (or `City, Country` where no state exists); a "Type instead" option preserves free text. The API contract is unchanged.
- **RefreshToken:** userId, tokenHash (SHA-256, unique), familyId, expiresAt (TTL), revokedAt, replacedByHash, createdByIp, userAgent
- **OneTimeToken:** userId, tokenHash, purpose (password_reset/email_verification), expiresAt (TTL), usedAt, requestedByIp
- **ConsultationSession:** id, expertId, topic, durationMinutes (30|60), slot, price, status (Confirmed|Completed)
- **PublicPost:** id, kind (insight/video), title, body, sector, imageUrl, videoPlacement (feed/profile), videoUrl, videoThumbnailUrl, videoDuration, author, likeCount, commentCount, liked, bookmarked, isMine, comments[], createdAt
- **ProfessionalApplication:** roleTitle, company, headlineRole, sector, experienceYears, hourlyRate, expertise[], availabilitySlots[], portfolioUrl, pitch, documents[], status, submittedAt
- **WithdrawPayoutMethod:** id, kind (bank/card/wallet), label, eta, custom?
- **EarningsEntryItem:** id, category, categoryLabel, description, amount, date
- **PayoutTransaction:** id, type (session/withdrawal), title, subtitle, amount, date, status (Settled/Processing/Completed)

Full TypeScript interfaces are in the frontend source files (`AuthScreen.tsx`, `ApplyProfessionalScreen.tsx`, `WithdrawScreen.tsx`, `EarningsScreen.tsx`, `MentorWorkspace.tsx`, `lynqqCatalog.ts`).

---

## 5. Webhooks

Outbound webhooks (HMAC-signed via `X-LYNQQ-Signature`) for partner integrations:

| Event | Payload |
|---|---|
| `consultation.created` | ConsultationSession |
| `consultation.confirmed` | ConsultationSession |
| `consultation.completed` | ConsultationSession |
| `application.submitted` | ProfessionalApplication |
| `application.approved` | ProfessionalApplication |
| `payout.completed` | PayoutTransaction |
| `payout.failed` | PayoutTransaction |

Retries: 3 attempts with exponential backoff.

---

## 6. Security

- **Transport:** HTTPS only in production; HSTS (1 year, preload).
- **Auth:** HS256 access JWT (15 min) + opaque refresh tokens (30 days), stored as SHA-256 hashes and rotated on every use. Reusing a rotated token revokes the token family.
- **Cookies:** refresh cookie is `httpOnly`, `Secure` in production, `SameSite=Lax` by default, scoped to `/api/v1/auth`.
- **CSRF:** Origin allowlist on state-changing auth routes; the access token is sent in the `Authorization` header, not a cookie.
- **Passwords:** bcrypt cost 12; reset invalidates all sessions via `tokenVersion`.
- **Brute force:** per-IP rate limits plus 10-attempt / 15-minute account lockout.
- **Enumeration:** generic login errors; `/auth/forgot-password` always returns 204.
- **Input validation:** Zod `.strict()` schemas on every endpoint; `$`/dotted keys rejected before queries (NoSQL injection, prototype pollution).
- **Rate limiting:** global, auth, login, signup, email (draft-7 headers).
- **CORS:** explicit origin allowlist with credentials; 32 KB JSON body cap.
- **Logging:** Pino with redaction of tokens, cookies, and passwords; `X-Request-Id` on every response.
- **Uploads:** profile photos (JPEG/PNG/WebP, 5 MB) and post media (cover image ≤ 6 MB; MP4/WebM/MOV video ≤ 60 MB and ≤ 2 minutes). MIME-checked, rate-limited, streamed to Cloudinary (`lynqq/profile pictures`, `lynqq/posts`, `lynqq/posts/videos`); videos are duration-verified server-side and old/orphaned assets are cleaned up.
- **Secrets:** environment only; `.env` gitignored.

---

## 7. Deployment

### Frontend
- Platform: Vercel / Netlify
- Root directory: `frontend/`
- Build command: `npm run build`
- Output: `frontend/dist/`
- Env: `VITE_API_BASE_URL=https://api.lynqq.space` (leave empty when using a same-origin proxy)

### Backend
- Platform: Railway / Render / Fly.io
- Root directory: `backend/`
- Build command: `npm run build` (tsc)
- Start command: `npm run start` (`node dist/index.js`)
- Env: see `backend/.env.example` — `DATABASE_URL` (MongoDB Atlas `mongodb+srv://` URI including the `/link` database name), `ACCESS_TOKEN_SECRET` (32+ random bytes), `FRONTEND_ORIGINS`, cookie settings, optional `DNS_SERVERS` (resolver override for SRV lookups behind restrictive DNS/VPNs), Cloudinary credentials for profile photos, optional SMTP
- Health: `GET /health` (liveness), `GET /ready` (MongoDB readiness)

Local development (the API uses the `DATABASE_URL` in `backend/.env`):
```bash
cd backend
npm run dev          # API against MongoDB Atlas
npm test             # auth integration tests (isolated in-memory MongoDB)
```

Accounts previously seeded into the Atlas `link` database still exist (`user@link.app` / `User@1234`, `mentor@link.app` / `Mentor@1234`); there is no seed script any more, so create accounts through `/auth/signup`.

### Database
- MongoDB (managed). Mongoose models define the indexes; there is no migration framework yet.
- Image Storage: Cloudinary (uploads, transformations, CDN delivery).

---

## 8. Versioning & Deprecation

- Path-based: `/api/v1`, `/api/v2`.
- Minor additive changes (new fields/endpoints) do not bump version.
- Breaking changes bump major version; old version supported 6 months with `Deprecation` + `Sunset` headers.

---

## 9. Changelog

### 1.1.0 (2026-12-02)
- Implemented production authentication backend: signup, login, refresh, logout, me, forgot/reset password, email verification.
- MongoDB models (users, refresh tokens, one-time tokens) with TTL indexes.
- Frontend auth wired to the API via `AuthContext` and a typed fetch client (in-memory access token, cookie refresh, automatic retry).
- Security hardening: Helmet, CORS allowlist, Zod validation, NoSQL-injection guards, rate limits, account lockout, refresh rotation with reuse detection.
- Added the `/ready` probe.

### 1.0.0 (2026-11-24)
- Initial production API specification and documentation.
- Endpoints for auth, users, experts, applications, consultations, messaging, posts, earnings, payouts, reviews, notifications, admin.
- Standard response envelope, pagination, error codes, rate limiting, webhooks, security.

---

## 10. Documentation Files

| File | Purpose |
|---|---|
| `docs/API.md` | Authoritative API specification (production-level) |
| `docs/DOCUMENTATION.md` | This consolidated document (overview, architecture, API, deployment) |

---

*LYNQQ — Expert Mentorship Network. Authentication backend (Express + TypeScript + MongoDB) and frontend integration implemented; remaining domain modules documented in `docs/API.md` are planned.*