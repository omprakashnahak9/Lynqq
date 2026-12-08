# LYNQQ — Expert Mentorship Network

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

## Environment

- Frontend: copy `frontend/.env.example` to `frontend/.env.local`; set `VITE_API_BASE_URL` only when the API is on a different origin.
- Backend: copy `backend/.env.example` to `backend/.env`; set `DATABASE_URL` and a 32+ byte `ACCESS_TOKEN_SECRET`.
- Profile photos and professional application documents: set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` from your Cloudinary dashboard. Without them the app still runs, but those uploads return a clear "not configured" error.
- Wallet top-ups: set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` from the Razorpay dashboard. Use `rzp_test_*` keys in development; the checkout runs in Razorpay test mode and no real money is charged. Without them the wallet still loads, but adding money returns a clear "not configured" error.

Using MongoDB Atlas: put the `mongodb+srv://…` URI in `DATABASE_URL`, include the database name (`…/link?retryWrites=true…`), and allow your IP under Atlas **Network Access**. If the API fails to start with `querySrv ECONNREFUSED` on Windows, set `DNS_SERVERS=1.1.1.1,1.0.0.1` in `backend/.env` — some VPN/DNS setups make Node report `127.0.0.1` as its resolver.

Generate a secret:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Offline country/state/city data ships in `frontend/public/locations/`. To regenerate it from the MIT `countries-states-cities` dataset: `cd frontend && npm run generate:locations`.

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

## Production email verification

The backend sends single-use, 6-digit verification codes through SMTP. Codes expire after 10 minutes, allow at most five attempts, and have a 60-second resend cooldown. For Resend, verify a domain you control and configure SPF, DKIM, and DMARC in its dashboard. Set the SMTP connection in the backend deployment secrets:

```env
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=resend
SMTP_PASS=<Resend API key>
MAIL_FROM="LYNQQ <auth@lynqq.space>"
REQUIRE_EMAIL_VERIFICATION=true
```

Keep the API key only in backend deployment secrets; never commit it or put it in frontend environment variables. Production startup rejects required email verification without SMTP credentials. In this mode, signup returns a verification-pending response without a login session. Users enter the emailed code, then sign in. The resend endpoint returns the same response for known and unknown addresses.

## Admin dashboard

Open `/admin` and sign in with an administrator account. This route has no signup option and uses the existing account login; accounts without the admin role are signed back out.

To grant admin access to an existing, email-verified account, run the following from a trusted operator environment with the backend's production `DATABASE_URL` configured:

```bash
cd backend
npm run admin:promote -- admin@example.com --confirm
```

This updates the existing account's role and invalidates its active sessions. Never expose the production database credentials or use this command as part of public signup.

## Verify

```bash
cd backend && npm run lint && npm test && npm run build
cd frontend && npm run lint && npm run build
```

