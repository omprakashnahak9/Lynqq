# LINK Backend API Documentation

Base URL (local): `http://localhost:4000`
Base URL (prod): `https://api.link.app` (TBD)

All endpoints are prefixed with `/api/v1`. Authentication uses a `Bearer` JWT in the `Authorization` header unless noted. Responses are JSON.

## Conventions

- **Content-Type:** `application/json` (requests and responses).
- **Auth:** `Authorization: Bearer <accessToken>`. Access tokens expire in 15 min; refresh tokens in 30 days.
- **Errors:** `{ "error": { "code": "STRING", "message": "human readable", "details": {} } }` with appropriate HTTP status.
- **Pagination:** `?page=1&limit=20` → response `{ "data": [...], "page", "limit", "total", "hasMore" }`.
- **IDs:** string UUIDs.
- **Timestamps:** ISO-8601 UTC.
- **Money:** numbers in the smallest currency unit? No — amounts are decimal numbers in the display currency (e.g. `240.00`).

---

## 1. Health

### `GET /health`
Liveness check.

**Response 200**
```json
{ "status": "ok" }
```

---

## 2. Authentication

### `POST /api/v1/auth/signup`
Create a new account.

**Body**
```json
{
  "name": "Alex Morgan",
  "email": "alex@example.com",
  "password": "Str0ng!Pass",
  "role": "user" | "mentor"
}
```

**Response 201**
```json
{
  "user": { "id", "name", "email", "role", "title", "company" },
  "accessToken": "...",
  "refreshToken": "..."
}
```

### `POST /api/v1/auth/login`
**Body** `{ "email", "password" }`

**Response 200** same shape as signup.

### `POST /api/v1/auth/oauth/:provider`
OAuth login (google | apple). Body: `{ "idToken" }`.

### `POST /api/v1/auth/forgot-password`
Body: `{ "email" }`. Sends reset link. Response 204.

### `POST /api/v1/auth/refresh`
Body: `{ "refreshToken" }` → `{ "accessToken" }`.

### `POST /api/v1/auth/logout`
Auth required. Revokes refresh token. 204.

### `GET /api/v1/auth/me`
Auth required. Returns current `AuthUser`.

---

## 3. Users & Profiles

### `GET /api/v1/users/:id`
Public profile.

### `PATCH /api/v1/users/me`
Auth required. Update own profile (name, title, company, bio, avatar).

### `GET /api/v1/users/me/sessions`
Auth required. List the current user's booked consultations.

---

## 4. Experts (Mentors)

### `GET /api/v1/experts`
List/search experts.

Query params: `sector`, `verified`, `availableNow`, `isNew`, `q` (search), `minRate`, `maxRate`, `sort` (rating|rate|sessions), pagination.

**Response**
```json
{
  "data": [ Expert ],
  "page": 1, "limit": 20, "total": 42, "hasMore": true
}
```

`Expert` shape: see `frontend/src/data/linkCatalog.ts` `Expert` interface (id, name, firstName, initials, role, company, sector, verified, isNew, availableNow, ratePerHour, sessionsCompleted, rating, bio, expertise[], availableSlots[]).

### `GET /api/v1/experts/:id`
Single expert with full bio & slots.

### `GET /api/v1/experts/:id/slots?date=YYYY-MM-DD`
Available time slots for a date.

### `POST /api/v1/experts/:id/favorite`
Auth required. Toggle favorite. Response `{ "favorited": bool }`.

---

## 5. Professional Applications

### `POST /api/v1/applications`
Auth required. Submit an application to become a mentor.

Body: `ProfessionalApplication` (roleTitle, company, headlineRole, sector, experienceYears, hourlyRate, expertise[], availabilitySlots[], portfolioUrl, pitch, documents[]).

**Response 201** `{ "application": { ...status: "Pending Approval", submittedAt } }`

### `GET /api/v1/applications/me`
Auth required. Get own application (or 404).

### `DELETE /api/v1/applications/me`
Withdraw application. 204.

### `GET /api/v1/applications` (admin)
List all applications with status filter.

### `PATCH /api/v1/applications/:id`
Admin. Update status (approve/reject).

---

## 6. Consultations / Bookings

### `POST /api/v1/consultations`
Auth required. Book a session.

Body
```json
{
  "expertId": "exp-1",
  "topic": "Pricing review",
  "durationMinutes": 30 | 60,
  "slot": "Tomorrow · 10:00 AM"
}
```

**Response 201** `ConsultationSession` (id, expertId, topic, durationMinutes, slot, price, status: "Confirmed").

### `GET /api/v1/consultations/:id`

### `PATCH /api/v1/consultations/:id`
Reschedule/cancel. Body `{ "slot", "status" }`.

### `GET /api/v1/consultations` (mentor)
Mentor's incoming requests. Query `status` (Pending|Confirmed|Completed).

### `POST /api/v1/consultations/:id/confirm` (mentor)
### `POST /api/v1/consultations/:id/complete` (mentor)

---

## 7. Messaging

### `GET /api/v1/conversations`
Auth required. List threads for current user (expertId, lastMessage, unreadCount).

### `GET /api/v1/conversations/:expertId/messages`
Paginated messages. `MessageItem` shape (id, sender: "me"|"expert", text, timestamp).

### `POST /api/v1/conversations/:expertId/messages`
Body `{ "text" }`. Response `MessageItem`.

### `POST /api/v1/conversations/:expertId/read`
Mark thread read. 204.

---

## 8. Insights (Feed)

### `GET /api/v1/insights`
Feed. Query: `sector`, `expertId`, pagination. Returns `InsightPost[]`.

### `GET /api/v1/insights/:id`

### `POST /api/v1/insights` (mentor)
Create insight. Body: title, excerpt, sector, readTime, mediaVariant?, mediaTitle?, mediaSubtitle?, comments[].

### `PATCH /api/v1/insights/:id` (author)
### `DELETE /api/v1/insights/:id` (author)

### `POST /api/v1/insights/:id/like` → `{ "liked": bool, "likes": number }`
### `POST /api/v1/insights/:id/bookmark` → `{ "bookmarked": bool }`
### `POST /api/v1/insights/:id/comments` Body `{ "text" }` → `PostComment`
### `DELETE /api/v1/insights/:id/comments/:commentId`

---

## 9. Earnings (Mentor)

### `GET /api/v1/earnings/summary?month=YYYY-MM`
Returns `{ total, byCategory: [{category, amount}], month }`.

### `GET /api/v1/earnings/entries?month=YYYY-MM&category=...`
Paginated `EarningsEntryItem[]`.

### `GET /api/v1/earnings/months`
List months with data.

---

## 10. Payouts & Withdrawals (Mentor)

### `GET /api/v1/payouts/balance`
`{ "availableBalance": number }`.

### `GET /api/v1/payouts/methods`
`WithdrawPayoutMethod[]`.

### `POST /api/v1/payouts/methods`
Add method. Body `{ "kind": "bank"|"card"|"wallet", "label", "details" }`.

### `DELETE /api/v1/payouts/methods/:id`

### `POST /api/v1/payouts/withdraw`
Body `{ "amount": number, "methodId": string }`.

Response 200 `WithdrawResult` (success with referenceId/timestamp/remainingBalance, or failure with reason).

### `GET /api/v1/payouts/history`
Paginated `PayoutTransaction[]` (type: session|withdrawal, title, subtitle, amount, date, status).

---

## 11. Reviews / Ratings (optional)

### `POST /api/v1/experts/:id/reviews`
Body `{ "rating": 1-5, "text" }`.

### `GET /api/v1/experts/:id/reviews`

---

## 12. Notifications

### `GET /api/v1/notifications`
### `POST /api/v1/notifications/:id/read`
### `POST /api/v1/notifications/read-all`

---

## 13. Admin

### `GET /api/v1/admin/users`
### `GET /api/v1/admin/experts/pending`
### `POST /api/v1/admin/experts/:id/verify`

---

## Data Models (summary)

See `frontend/src/data/linkCatalog.ts` and component interfaces for canonical shapes:
- `Expert`, `InsightPost`, `PostComment`, `MessageItem`, `ConversationThread`, `ConsultationSession`
- `AuthUser` (`frontend/src/components/AuthScreen.tsx`)
- `ProfessionalApplication`, `UploadedApplicationDocument` (`ApplyProfessionalScreen.tsx`)
- `WithdrawPayoutMethod`, `WithdrawResult` (`WithdrawScreen.tsx`)
- `EarningsEntryItem`, `EarningsCategoryKey` (`EarningsScreen.tsx`)
- `PayoutTransaction`, `PayoutMethod`, `ClientRequest`, `ClientThread`, `ClientMessageItem` (`MentorWorkspace.tsx`)

## Error Codes (examples)

| Code | HTTP | Meaning |
|---|---|---|
| `UNAUTHORIZED` | 401 | Missing/invalid token |
| `FORBIDDEN` | 403 | Not allowed |
| `NOT_FOUND` | 404 | Resource not found |
| `VALIDATION_ERROR` | 422 | Invalid input |
| `CONFLICT` | 409 | Duplicate (email, slot) |
| `INSUFFICIENT_BALANCE` | 400 | Withdrawal exceeds balance |
| `SLOT_UNAVAILABLE` | 409 | Slot already booked |

## Versioning

Path-based: `/api/v1`. Breaking changes bump to `/api/v2`.

---

*Generated from the LINK frontend codebase. Backend implementation pending.*