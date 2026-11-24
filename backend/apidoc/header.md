# LINK API

Welcome to the LINK Backend API documentation. LINK is an expert mentorship network connecting users with verified professionals for insights, messaging, and 1-on-1 consultations.

## Base URL
- Production: `https://api.link.app`
- Local: `http://localhost:4000`

## Authentication
Most endpoints require a `Bearer` JWT in the `Authorization` header. Obtain tokens via `/api/v1/auth/signup` or `/api/v1/auth/login`. Access tokens expire in 15 minutes; use `/api/v1/auth/refresh` with a refresh token.

## Versioning
Path-based: `/api/v1`. Breaking changes bump to `/api/v2`.