# LYNQQ Backend

Express + TypeScript REST API backed by MongoDB Atlas. Deploy independently from the frontend.

## Structure

```
backend/
├── src/
│   ├── config/       # env (Zod), MongoDB connection, Pino logger
│   ├── controllers/  # HTTP request/response handlers
│   ├── models/       # Mongoose schemas (User, RefreshToken, OneTimeToken)
│   ├── routes/       # /api/v1 endpoints
│   ├── services/     # auth, token, email, Cloudinary business logic
│   ├── middleware/   # auth, validation, rate limits, CSRF, errors
│   ├── validators/   # Zod request schemas
│   ├── utils/        # shared helpers (AppError, cookies, HTTP envelope, …)
│   ├── app.ts        # Express app and middleware chain
│   └── index.ts      # bootstrap and graceful shutdown
├── tests/            # Node test runner + supertest + in-memory MongoDB
├── dist/             # compiled output from `npm run build` (gitignored)
├── .env.example      # documented environment variables
└── package.json
```

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the API against `DATABASE_URL` with hot reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run start` | Run the compiled build (deployment) |
| `npm run lint` | Type-check without emitting |
| `npm test` | Run the integration suite (isolated in-memory MongoDB, never touches Atlas) |

Configuration: copy `.env.example` to `.env` and set `DATABASE_URL` and a 32+ byte `ACCESS_TOKEN_SECRET`. Profile photos require the three `CLOUDINARY_*` values; without them the avatar endpoint returns a clear `503`.

Full endpoint contract: [../docs/API.md](../docs/API.md).
