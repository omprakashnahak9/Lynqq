# LINK — Expert Mentorship Network

A PWA connecting users with verified professionals, founders, advisors, and industry experts for insights, messaging, and 1-on-1 consultations.

## Project structure

- `frontend/` — React + Vite PWA (deploy independently)
- `backend/` — Express + TypeScript + MongoDB API (deploy independently)

## Run locally

### Frontend
```bash
cd frontend
npm install
npm run dev
```
Opens on http://localhost:3000. Requests to `/api` are proxied to `http://localhost:4000`.

### Backend
```bash
cd backend
npm install
copy .env.example .env
npm run dev
```
Opens on http://localhost:4000.

No MongoDB installed? Use the bundled in-memory database (downloads a MongoDB binary on first run):
```bash
npm run dev:memory
```
It starts the API and seeds two demo accounts:

| Role | Email | Password |
|---|---|---|
| User | `user@link.app` | `User@1234` |
| Mentor | `mentor@link.app` | `Mentor@1234` |

To seed a real database instead: `npm run seed`.

## Environment

- Frontend: copy `frontend/.env.example` to `frontend/.env.local`; set `VITE_API_BASE_URL` only when the API is on a different origin.
- Backend: copy `backend/.env.example` to `backend/.env`; set `DATABASE_URL` and a 32+ byte `ACCESS_TOKEN_SECRET`.
- Profile photos: set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` from your Cloudinary dashboard. Without them the app still runs; photo uploads return a clear "not configured" error.

Using MongoDB Atlas: put the `mongodb+srv://…` URI in `DATABASE_URL`, include the database name (`…/link?retryWrites=true…`), and allow your IP under Atlas **Network Access**. If `npm run seed` fails with `querySrv ECONNREFUSED` on Windows, set `DNS_SERVERS=1.1.1.1,1.0.0.1` in `backend/.env` — some VPN/DNS setups make Node report `127.0.0.1` as its resolver.

Generate a secret:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Auth API

Base path: `/api/v1`. Access tokens (15 min) are returned in the body and kept in memory; refresh tokens (30 days) travel in an `httpOnly` cookie and rotate on every refresh.

| Method | Path |
|---|---|
| POST | `/api/v1/auth/signup` |
| POST | `/api/v1/auth/login` |
| POST | `/api/v1/auth/refresh` |
| POST | `/api/v1/auth/logout` |
| GET | `/api/v1/auth/me` |
| POST | `/api/v1/auth/forgot-password` |
| POST | `/api/v1/auth/reset-password` |
| POST | `/api/v1/auth/verify-email` |
| POST | `/api/v1/auth/resend-verification` |

Full details: `docs/API.md` and `docs/DOCUMENTATION.md`.

## Verify

```bash
cd backend && npm run lint && npm test && npm run build
cd frontend && npm run lint && npm run build
```

