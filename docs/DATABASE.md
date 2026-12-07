# LYNQQ — Database Documentation

**Database:** MongoDB (managed)
**Image Storage:** Cloudinary (uploads, transformations, CDN delivery)
**Cache:** Redis (planned)

---

## 1. Overview

LYNQQ uses **MongoDB** as its primary data store. Collections hold documents; relationships are expressed either by **embedding** (nested arrays/objects inside a document) or by **referencing** (storing foreign `_id`s). Image assets are stored in **Cloudinary** and only their URLs/metadata are persisted in MongoDB.

---

## 2. Entity-Relationship Diagram (MongoDB collections)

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

---

## 3. Collections

### `users`
```json
{
  "_id": "uuid",
  "name": "string",
  "email": "string (unique)",
  "passwordHash": "string",
  "provider": "email | google | apple",
  "role": "user | mentor | admin",
  "title": "string",
  "company": "string",
  "bio": "string",
  "avatarUrl": "string (Cloudinary URL)",
  "createdAt": "date",
  "updatedAt": "date"
}
```

### `pending_signups`
Holds a signup until its email code is confirmed. A `users` document is only created when verification succeeds, so abandoned signups never leave an unverified account. Documents expire automatically via a TTL index.
```json
{
  "_id": "uuid",
  "name": "string",
  "email": "string (unique)",
  "passwordHash": "string",
  "role": "user | mentor",
  "codeHash": "string",
  "codeSalt": "string",
  "attempts": "number",
  "codeExpiresAt": "date (10 minutes)",
  "lastSentAt": "date (resend cooldown)",
  "expiresAt": "date (24-hour TTL index)",
  "createdAt": "date",
  "updatedAt": "date"
}
```

### `experts`
```json
{
  "_id": "uuid",
  "userId": "ref -> users._id",
  "firstName": "string",
  "initials": "string",
  "role": "string",
  "company": "string",
  "sector": "Product & AI | Venture | Design | Growth",
  "verified": "boolean",
  "isNew": "boolean",
  "availableNow": "boolean",
  "ratePerHour": "number",
  "sessionsCompleted": "number",
  "rating": "string",
  "bio": "string",
  "expertise": ["string"],
  "availableSlots": ["string"],
  "portraitVariant": "string",
  "accentBg": "string",
  "createdAt": "date"
}
```

### `applications`
```json
{
  "_id": "uuid",
  "userId": "ref -> users._id",
  "roleTitle": "string",
  "company": "string",
  "headlineRole": "string",
  "sector": "string",
  "experienceYears": "string",
  "hourlyRate": "number",
  "expertise": ["string"],
  "availabilitySlots": ["string"],
  "portfolioUrl": "string",
  "pitch": "string",
  "documents": [
    { "id": "gov_id|role_proof|certifications", "label": "string", "required": "bool", "fileName": "string", "fileSize": "string", "cloudinaryUrl": "private", "cloudinaryPublicId": "private", "cloudinaryResourceType": "image|raw", "fileFormat": "pdf|jpg|png|webp" }
  ],
  "status": "Pending Approval | Approved | Rejected",
  "submittedAt": "date",
  "reviewedAt": "date|null",
  "reviewedBy": "ref -> users._id|null"
}
```
Document storage fields are excluded from normal Mongoose queries and applicant API responses. The per-user application index enforces one submitted application at a time.

### `consultations`
```json
{
  "_id": "uuid",
  "expertId": "ref -> experts._id",
  "userId": "ref -> users._id",
  "topic": "string",
  "durationMinutes": 30 | 60,
  "slot": "string",
  "price": "number",
  "status": "Pending | Confirmed | Completed | Cancelled",
  "createdAt": "date",
  "updatedAt": "date"
}
```

### `conversations`
```json
{
  "_id": "uuid",
  "expertId": "ref -> experts._id",
  "userId": "ref -> users._id",
  "messages": [
    { "id": "uuid", "sender": "me | expert", "text": "string", "timestamp": "date" }
  ],
  "unreadCount": "number",
  "updatedAt": "date"
}
```

### `posts`
```json
{
  "_id": "ObjectId",
  "author": "ref -> users._id",
  "kind": "insight | video",
  "title": "string (3-160)",
  "body": "string (10-4000)",
  "sector": "Product & AI | Venture | Design | Growth",
  "imageUrl": "string (Cloudinary URL) | null",
  "imagePublicId": "string | null (select: false)",
  "videoPlacement": "feed | profile",
  "videoUrl": "string (Cloudinary URL) | null",
  "videoPublicId": "string | null (select: false)",
  "videoThumbnailUrl": "string (Cloudinary URL) | null",
  "videoDuration": "string (MM:SS) | null",
  "likes": ["ref -> users._id"],
  "bookmarks": ["ref -> users._id"],
  "comments": [
    {
      "_id": "ObjectId",
      "author": "ref -> users._id",
      "body": "string (1-1000)",
      "createdAt": "date"
    }
  ],
  "createdAt": "date",
  "updatedAt": "date"
}
```
Indexes: `{ author: 1, _id: -1 }`, `{ sector: 1, _id: -1 }`, `{ bookmarks: 1 }`.

### `earnings` (embedded in user or separate collection)
```json
{
  "_id": "uuid",
  "userId": "ref -> users._id (mentor)",
  "month": "YYYY-MM",
  "total": "number",
  "entries": [
    { "id": "uuid", "category": "sessions|retainers|reviews|workshops|audits|bonuses", "categoryLabel": "string", "description": "string", "amount": "number", "date": "date" }
  ]
}
```

### `payout_methods` (embedded in user or separate)
```json
{
  "_id": "uuid",
  "userId": "ref -> users._id (mentor)",
  "kind": "bank | card | wallet",
  "label": "string",
  "eta": "string",
  "custom": "boolean",
  "details": "object (encrypted)",
  "createdAt": "date"
}
```

### `payout_transactions`
```json
{
  "_id": "uuid",
  "userId": "ref -> users._id (mentor)",
  "type": "session | withdrawal",
  "title": "string",
  "subtitle": "string",
  "amount": "number",
  "date": "date",
  "status": "Settled | Processing | Completed",
  "methodId": "ref -> payout_methods._id",
  "referenceId": "string",
  "createdAt": "date"
}
```

### `reviews`
```json
{
  "_id": "uuid",
  "expertId": "ref -> experts._id",
  "userId": "ref -> users._id",
  "rating": "number (1-5)",
  "text": "string",
  "createdAt": "date"
}
```

### `favorites`
```json
{
  "userId": "ref -> users._id",
  "expertIds": ["ref -> experts._id"],
  "updatedAt": "date"
}
```

### `notifications`
```json
{
  "_id": "uuid",
  "userId": "ref -> users._id",
  "type": "string",
  "title": "string",
  "body": "string",
  "read": "boolean",
  "createdAt": "date"
}
```

---

## 4. Embedded vs Referenced

| Collection | Strategy | Reason |
|---|---|---|
| `users` | — | Root entity |
| `experts` | Referenced via `userId` | 1:1 with user, queried independently |
| `applications` | Referenced via `userId` | Queried by admin/user independently |
| `consultations` | Referenced (`userId`, `expertId`) | Queried by both parties, status updates |
| `conversations` | Embedded `messages[]` | Messages always read with thread; bounded growth |
| `posts` | Embedded `comments[]` | Comments read with post; moderate growth |
| `earnings` | Embedded `entries[]` per month | Monthly aggregation; bounded |
| `payout_methods` | Embedded in user or separate | Small, user-scoped |
| `payout_transactions` | Separate collection | Unbounded growth, paginated |
| `favorites` | Embedded `expertIds[]` | Small array per user |
| `reviews` | Separate collection | Queried by expert, paginated |
| `notifications` | Separate collection | Unbounded, paginated |

---

## 5. Cloudinary Image Storage

All user-uploaded images and videos (avatars, application documents, post cover images, post videos, mentor portraits) are stored in **Cloudinary**. MongoDB stores only the resulting URL and metadata.

### Stored fields
- `avatarUrl` (users) — Cloudinary secure URL
- `documents[].cloudinaryUrl` (applications) — document uploads
- `imageUrl` / `imagePublicId` (posts) — optional post cover images
- `videoUrl` / `videoPublicId` / `videoThumbnailUrl` (posts) — optional post videos (≤ 2 minutes) and their generated thumbnail
- Expert portraits are static assets served from the frontend (not Cloudinary).

### Upload flow
1. Client requests a signed upload URL from the backend (`POST /api/v1/uploads/sign`).
2. Client uploads directly to Cloudinary.
3. Client sends the returned `secure_url` + `public_id` to the backend, which persists it in the relevant document.

### Transformations
Cloudinary URL transformations (resize, crop, format) are applied via URL parameters, e.g. `https://res.cloudinary.com/<cloud>/image/upload/w_200,h_200,c_fill/...`. No re-upload needed.

### Folders
- `lynqq/profile pictures`
- `lynqq/documents`
- `lynqq/posts`
- `lynqq/posts/videos`

---

## 6. Indexes (recommended)

- `users`: unique on `email`
- `experts`: `sector`, `verified`, `availableNow`, text index on `name` + `bio` + `expertise`
- `consultations`: compound `(userId, status)`, `(expertId, status)`, `slot`
- `conversations`: unique compound `(userId, expertId)`
- `posts`: `(author, _id desc)`, `(sector, _id desc)`, `bookmarks`
- `payout_transactions`: `(userId, date desc)`
- `notifications`: `(userId, read, createdAt desc)`

---

## 7. Schema Changes

- No migration framework yet. Mongoose schemas in `backend/src/models/` are authoritative.
- Indexes are synced automatically in development (`autoIndex`); create them explicitly in production.

---

*Database design for the LYNQQ backend. Implementation pending.*