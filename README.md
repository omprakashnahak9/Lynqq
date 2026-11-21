# LINK — Expert Mentorship Network

A PWA connecting users with verified professionals, founders, advisors, and industry experts for insights, messaging, and 1-on-1 consultations.

## Project structure

- `frontend/` — React + Vite PWA (deploy independently)
- `backend/` — Express API (deploy independently)

## Run locally

### Frontend
```bash
cd frontend
npm install
npm run dev
```
Opens on http://localhost:3000

### Backend
```bash
cd backend
npm install
npm run dev
```
Opens on http://localhost:4000

## Environment

- Frontend: copy `frontend/.env.example` to `frontend/.env.local` and set `GEMINI_API_KEY`.
- Backend: copy `backend/.env.example` to `backend/.env` and set values.