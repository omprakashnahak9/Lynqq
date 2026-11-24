# LINK — System Architecture

![LINK System Architecture](./architecture.png)

## 1. High-level overview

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
        STRIPE[Stripe Connect<br/>Payouts]
        OAUTH[Google / Apple<br/>OAuth]
        FONTS[Google Fonts]
        CLOUD[Cloudinary<br/>Image Storage]
    end

    FE -- HTTPS/JSON --> API
    SVC --> DB
    SVC --> CACHE
    SVC --> GEMINI
    SVC --> STRIPE
    SVC --> CLOUD
    AUTH --> OAUTH
    FE --> FONTS
```

## 2. Frontend screen flow

```mermaid
flowchart TD
    W[WelcomeOnboarding] --> A[AuthScreen]
    A -->|new account| O[PostSignupOnboarding]
    A -->|existing| WS
    O --> WS
    WS{role?}
    WS -->|user| LW[LinkWorkspace]
    WS -->|mentor| MW[MentorWorkspace]

    LW --> Feed[Feed / Experts / Messages / Profile]
    MW --> MFeed[Mentor Feed / Requests / Earnings / Profile]

    LW --> Apply[ApplyProfessionalScreen]
    MW --> Earn[EarningsScreen]
    MW --> With[WithdrawScreen]
    MW --> Acct[AccountsScreen]
```

## 3. Booking flow (sequence)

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
    U->>API: POST /consultations {expertId, topic, duration, slot}
    API->>DB: create booking (Confirmed)
    API-->>U: ConsultationSession
    API-->>E: notify new request (Pending)
    E->>API: POST /consultations/:id/confirm
    API->>DB: update status Confirmed
    E->>API: POST /consultations/:id/complete
    API->>DB: update status Completed
    API->>DB: create EarningsEntry (session)
```

## 4. Earnings & withdrawal flow

```mermaid
flowchart TD
    S[Completed Session] --> E[Earnings Entry created]
    E --> Bal[Available Balance updated]
    Bal --> W[WithdrawScreen]
    W --> M{Select Method}
    M --> Bank[Bank ACH]
    M --> Card[Card]
    M --> Wallet[Stripe Connect]
    W --> P[POST /payouts/withdraw]
    P --> V{Balance OK?}
    V -- No --> Fail[Failure response]
    V -- Yes --> Proc[Processing]
    Proc --> Hist[PayoutTransaction recorded]
    Proc --> Stripe[Stripe Connect transfer]
    Stripe --> Settled[Settled]
```

## 5. Data model (MongoDB collections)

> MongoDB is a document store. Collections hold documents; relationships are expressed either by **embedding** (nested arrays/objects) or by **referencing** (storing foreign `_id`s). The diagram below marks embedded arrays vs. references.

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

## 6. Authentication flow

```mermaid
sequenceDiagram
    participant C as Client
    participant A as Auth API
    participant O as OAuth Provider

    C->>A: POST /auth/signup or /login
    A-->>C: accessToken + refreshToken
    C->>A: GET /auth/me (Bearer token)
    A-->>C: AuthUser

    alt OAuth
        C->>O: redirect
        O-->>C: idToken
        C->>A: POST /auth/oauth/:provider {idToken}
        A-->>C: tokens
    end

    C->>A: POST /auth/refresh {refreshToken}
    A-->>C: new accessToken
```

## 7. Component map (frontend)

```mermaid
flowchart TB
    App[App.tsx] --> Welcome[WelcomeOnboarding]
    App --> Auth[AuthScreen]
    App --> Onboard[PostSignupOnboarding]
    App --> Apply[ApplyProfessionalScreen]
    App --> LW[LinkWorkspace]
    App --> MW[MentorWorkspace]
    App --> Offline[OfflineIndicator]

    LW --> Feed[Feed tab]
    LW --> Experts[Experts tab]
    LW --> Msgs[Messages tab]
    LW --> Prof[Profile tab]

    MW --> MFeed[Mentor Feed]
    MW --> Req[Requests tab]
    MW --> Earn[Earnings tab]
    MW --> MProf[Mentor Profile]

    MW --> Earnings[EarningsScreen]
    MW --> Withdraw[WithdrawScreen]
    MW --> Accounts[AccountsScreen]
```

## Deployment

- **Frontend:** Vercel/Netlify, root directory `frontend/`. Build: `npm run build` → `dist/`.
- **Backend:** Railway/Render/Fly, root directory `backend/`. Start: `npm run start` (runs `dist/index.js`).
- **Database:** MongoDB (managed). Migrations in `backend/database/migrations`.
- **Image Storage:** Cloudinary (uploads, transformations, CDN delivery).
- **Env:** `frontend/.env.local` (GEMINI_API_KEY), `backend/.env` (PORT, DATABASE_URL, GEMINI_API_KEY).