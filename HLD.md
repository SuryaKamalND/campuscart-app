# High-Level Design (HLD)

## CampusCart: Real-Time Student Marketplace

Related documents: [PRD.md](PRD.md) · [LLD.md](LLD.md)

---

## 1. Purpose

This document describes how CampusCart is built: the two deployed parts, rendering, login and security, live updates, payments, the MongoDB design and hosting, and why each choice was made. Code-level details are in the LLD.

## 2. System Context

```mermaid
flowchart LR
    B["Browser"] -- "pages and /api/*" --> N["Next.js<br/>(Vercel)"]
    N -- "forwards /api/*<br/>server components fetch" --> E["Express + Socket.IO<br/>(Render)"]
    B -- "WebSocket" --> E
    B -- "payment window" --> RZ["Razorpay (test mode)"]
    E -- "create order, check payment" --> RZ
    RZ -- "signed webhook" --> E
    E -- "OAuth code exchange" --> G["Google"]
    E --> M[("MongoDB Atlas<br/>data + GridFS photos")]
```

### Why the frontend forwards `/api/*`

Vercel and Render are different sites. If the browser called Render directly, the login cookie would be a third-party cookie, which some browsers block. Instead, the browser calls `/api/...` on the frontend's own address and Next.js forwards it. The cookie is first-party, and ordinary requests need no CORS.

WebSocket connections are long-lived and go **directly** to Render. They can't use that cookie, so they log in with a short-lived token (section 5.4).

## 3. Architecture Style

A **separate frontend and backend**. The backend is a layered monolith:

```
Route → requireAuth / requireRole → validate → route handler → service → Mongoose
                                                      └→ realtime.emit(...)
errors → errorHandler
```

All rules (who may do what, what an order can become) live in backend services. The frontend only improves the experience, and is never trusted.

## 4. Server-Side Rendering

| Page | Rendered where | Why |
|---|---|---|
| Browse, item page | Server, on each request | Content appears immediately, shared links show a preview, status is current |
| Chat, Buy button, live status, forms | Browser (`'use client'`) | They need clicks, state or a socket |

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js server
    participant E as Express
    B->>N: GET /listings/abc
    N->>E: GET /api/listings/abc (no-store)
    E-->>N: listing JSON
    N-->>B: finished HTML with title, price, photos
    B->>B: hydrate the small interactive parts
    B->>E: WebSocket: watch this listing
```

- `generateMetadata` runs on the server too, so chat apps can show the title and photo for a shared link.
- `cache: 'no-store'` means the page is built for each request. A cached page could show a sold item as available.
- Server components send no JavaScript for themselves. Only the interactive pieces are downloaded.

## 5. Login and Security

### 5.1 Passwords

Passwords are hashed with **bcrypt** (cost 12). Bcrypt adds a random salt to each hash, so two users with the same password have different hashes, and it is slow on purpose, which makes guessing expensive. Encryption would be wrong here because it can be reversed.

A wrong email and a wrong password give the same message. When the email doesn't exist, a dummy hash is still compared, so response time doesn't reveal which emails are registered.

### 5.2 JWT

| Property | Value | Why |
|---|---|---|
| Contents | user id, token version | Small and not secret. Anyone holding a JWT can read it. |
| Lifetime | 2 hours | Limits the damage if it is stolen |
| Algorithm | HS256, fixed when verifying | Prevents tricks that switch the algorithm |
| Storage | `HttpOnly`, `Secure`, `SameSite=Lax` cookie | Page scripts can't read it; other sites can't send it with their POST requests |

The user is loaded on each request, so bans and role changes work **immediately** instead of when the token expires. `tokenVersion` is increased on a ban or an account link, which makes all older tokens invalid. The cost is one small database read per request.

### 5.3 Google login (OAuth 2.0 authorization code with PKCE)

```mermaid
sequenceDiagram
    participant B as Browser
    participant E as Express
    participant G as Google
    B->>E: GET /api/auth/google
    E->>E: create state + PKCE verifier, store in a short-lived cookie
    E-->>B: 302 to Google
    B->>G: user approves
    G-->>B: 302 to /api/auth/google/callback?code&state
    B->>E: callback
    E->>E: does state match the cookie?
    E->>G: exchange code + secret + verifier
    G-->>E: ID token
    E->>E: verify signature, audience, email_verified
    E-->>B: set our own JWT cookie, 302 to /
```

- `state` stops an attacker from logging a victim into the attacker's account.
- PKCE makes a stolen `code` useless.
- After login the app uses **its own** JWT. Google is only asked who the user is.

**Linking accounts:** email addresses aren't verified on password sign-up. Someone could register a victim's address first and wait. So when a Google login matches an existing password account, the old password is removed and old tokens are cancelled. The verified owner of the address keeps the account.

### 5.4 WebSocket login

The browser asks `POST /api/auth/socket-token` (cookie needed) for a JWT that lasts 60 seconds and has the audience `socket`. It is only accepted when opening a socket, and a normal login token isn't accepted there. A new one is fetched for each reconnection.

### 5.5 Authorization

| Check | Example | Where |
|---|---|---|
| Logged in? | Create a listing | `requireAuth` |
| Right role? | Ban a user | `requireRole('admin')` |
| Owner or participant? | Edit a listing, read a chat | In the service, as part of the query |

Role checks alone aren't enough: every student has the role `user`, but may only edit their **own** listings. Hiding a button in the frontend is convenience, not security.

### 5.6 Input sanitization

| Attack | Example | Defense |
|---|---|---|
| NoSQL injection | `{"email": {"$ne": null}}` | Zod requires strings; Mongoose `sanitizeFilter` as a second layer |
| Cross-site scripting | `<script>` in a description | Stored as plain text; React escapes it; `dangerouslySetInnerHTML` is never used |
| Regex injection | `.*.*.*` in a search | Search uses a text index; admin user lookup escapes special characters |
| Extra fields | `"role": "admin"` at sign-up | Zod removes unknown fields, and services pick fields by name |
| Fake file type | A program renamed to `.jpg` | The file's first bytes are checked |

Validation answers "is this acceptable?". Sanitization makes accepted text safe and tidy. Escaping happens at **output**, by React, so data is stored as the user wrote it.

## 6. Real-Time Design

| Room | Who can join | Events |
|---|---|---|
| `listing:{id}` | Anyone, also logged out | `listing:status` |
| `conversation:{id}` | Only its buyer and seller | `message:new` |
| `user:{id}` | Only that user, joined automatically | `conversation:updated` |

```mermaid
sequenceDiagram
    participant A as Buyer
    participant S as Socket server
    participant M as MongoDB
    participant C as Seller
    A->>S: message:send {conversationId, text, clientId} + callback
    S->>S: validate, check participant
    S->>M: save message
    S-->>A: callback {ok, message}
    S-->>C: message:new
```

- **Save first, then send.** If the server stops in between, the message isn't lost; it appears on the next load.
- **Reconnecting:** events sent while offline are missed, so after reconnecting the page fetches messages newer than the last one it has.
- **No duplicates:** each message has a `clientId` made in the browser. A unique index makes a retry harmless.
- **Why WebSocket here, and SSE in QuizForge?** Chat needs both directions. QuizForge only sent text one way.
- **Scaling:** rooms live in one process. With several backend instances, a Redis adapter would connect them.

## 7. Payments

### 7.1 States

```mermaid
stateDiagram-v2
    direction LR
    state "Listing" as L {
        [*] --> available
        available --> reserved: buyer starts paying
        reserved --> sold: payment verified
        reserved --> reserved: expired, next buyer takes over
        available --> removed: seller or admin
    }
```

An order goes `created → paid`, or `created → needs_refund` if the item was already taken by someone else, or `created → failed` if Razorpay couldn't create the payment.

### 7.2 Flow

```mermaid
sequenceDiagram
    participant B as Browser
    participant E as Express
    participant M as MongoDB
    participant R as Razorpay
    B->>E: POST /listings/:id/orders
    E->>M: atomic: reserve if available or expired
    E->>R: create order (amount from OUR database)
    E-->>B: razorpayOrderId, keyId
    B->>R: pay in the Razorpay window
    R-->>B: payment id + signature
    B->>E: POST /orders/:id/verify
    E->>E: check HMAC signature
    E->>R: fetch payment: captured? right amount?
    E->>M: listing sold, order paid
    R->>E: webhook payment.captured (independent)
    E->>E: check HMAC of the raw body
    E->>M: same finalize function, changes nothing the second time
```

| Rule | Reason |
|---|---|
| Price is read from the database | A user could change a price sent by the browser |
| Signature checked with HMAC-SHA256 | Only Razorpay and the server know the secret |
| Two ways to finish: browser and webhook | The browser may close right after paying |
| Finalizing is **idempotent** | Both ways can happen, and webhooks can repeat |
| Reservation expires through the query itself | No scheduled job needed: an expired reservation simply counts as available |

## 8. Data Model: Embedding vs. Referencing

```mermaid
erDiagram
    USER ||--o{ LISTING : sells
    LISTING ||--o{ CONVERSATION : about
    CONVERSATION ||--o{ MESSAGE : contains
    USER ||--o{ ORDER : buys
    LISTING ||--o{ ORDER : "sold through"
```

| Data | Choice | Why |
|---|---|---|
| Photos' details in a listing | **Embedded** array (max 3) | Always shown with the listing, few, belong to nothing else |
| Reservation in a listing | **Embedded** object | Must change together with the status, in one atomic update |
| Item title, price and category in an order | **Embedded snapshot** | A receipt must show what was bought, even if the listing changes later |
| Seller of a listing | **Referenced** | One seller has many listings; a name change should happen in one place |
| Messages of a conversation | **Referenced**, own collection | Can grow without limit, and one document can't exceed 16 MB. Also loaded page by page. |
| Last message in a conversation | **Embedded copy** | The conversation list would otherwise need a query per conversation |

Rule of thumb used: **embed** what is small, limited and read together; **reference** what grows, is shared or is used alone.

The two copies (snapshot and last message) are deliberate. The first must never change, and the second is rewritten with every message.

## 9. Aggregation

| Endpoint | Pipeline |
|---|---|
| `GET /api/stats/me` | `$match` own paid orders → `$facet`: per month, per category, totals |
| `GET /api/admin/stats` | `$match` paid → `$facet`: totals, top categories, top sellers (`$group` → `$sort` → `$limit` → `$lookup` name) |

The database does the counting, so the backend doesn't load thousands of orders to add them up. `$match` comes first so it can use an index and later stages handle less data. `$lookup` comes **after** `$limit`, so it runs for 5 sellers instead of all of them.

## 10. Indexing

| Collection | Index | Serves |
|---|---|---|
| listings | `{ status: 1, category: 1, createdAt: -1 }` | Browse a category, newest first |
| listings | `{ status: 1, createdAt: -1 }` | Browse everything, newest first |
| listings | text on `title` (weight 5) and `description` | Search |
| listings | `{ seller: 1, createdAt: -1 }` | My listings |
| conversations | unique `{ listing: 1, buyer: 1 }` | One chat per buyer and item |
| conversations | `{ buyer: 1, updatedAt: -1 }`, `{ seller: 1, updatedAt: -1 }` | Conversation list |
| messages | `{ conversation: 1, _id: -1 }` | Chat history in pages |
| messages | unique `{ conversation: 1, sender: 1, clientId: 1 }` | No duplicates on retry |
| orders | `{ seller: 1, status: 1, paidAt: -1 }`, `{ buyer: 1, createdAt: -1 }` | Statistics, purchases |
| users | unique `email`; unique `googleId` only where it exists | Login |

Compound indexes follow **ESR**: fields matched by **E**quality first, then **S**ort, then **R**ange. The price range isn't in the index: it is checked on the matching documents, which is fine because status and category have already narrowed the list.

`scripts/explain.js` compares `COLLSCAN` with `IXSCAN` on 20,000 generated listings.

## 11. File Uploads

```
browser → POST /api/images (multipart) → requireAuth → size and count limits
        → check first bytes → GridFS under a random id → { id }
listing form then sends only the image ids
```

- Photos go to GridFS because files on Render's free disk disappear with each restart or deploy.
- The original file name is never used.
- Photos are served with the checked type, `X-Content-Type-Options: nosniff` and a long cache time, since a photo with a given id never changes.
- A listing may only use photos uploaded by the same user.

## 12. Responsive Layout

Mobile first: the base styles are for phones, and `min-width` media queries add space for larger screens.

| Width | Browse | Chat |
|---|---|---|
| under 640 px | 2 columns, filters behind a button | List **or** chat |
| 640–1023 px | 3 columns | List and chat side by side |
| 1024 px and up | Filter sidebar, 4 columns | Same, wider |

## 13. Deployment

| Part | Host | Settings |
|---|---|---|
| Frontend | Vercel | Root folder `frontend`, environment variables, runs in Singapore (`vercel.json`), deploys on every push to `main` |
| Backend | Render web service | `render.yaml`: root folder `backend`, `npm ci`, `node src/server.js`, health check `/api/health`, Singapore |
| Database | MongoDB Atlas | Free cluster in Singapore, its own database user with a generated password |

- Render was chosen because it runs a normal long-lived Node process, which WebSockets need. Serverless functions stop after each request.
- The backend listens on `0.0.0.0:$PORT`. On `SIGTERM` it stops accepting requests and closes sockets and the database before exiting.
- Google login and payments are optional. Without their keys they answer that they aren't set up, and the rest of the site works. With keys, the Google callback address and Razorpay webhook address must be registered for the live site.
- All three parts are in the same region. One page needs several requests between them, so distance would add up.
- Render's free plan has no fixed outgoing address that belongs only to this app, so Atlas has to accept connections from anywhere. The database password is therefore the real protection and is stored only in Render.
- Rollback: both hosts can restore an earlier deploy.

## 14. Key Design Decisions

| Decision | Choice | Alternatives | Why |
|---|---|---|---|
| Rendering | Next.js SSR | React SPA, static pages | Link previews and fast first view with current data |
| Backend | Separate Express app | Next.js API routes | Socket.IO needs a long-lived server |
| Real-time library | Socket.IO | Plain `ws` | Rooms, reconnection and callbacks are built in |
| Session | JWT in an HttpOnly cookie | `localStorage`, server sessions | Scripts can't steal it from a cookie |
| Payments | Razorpay | Stripe | Common in India, simple test mode |
| Reservation | Atomic update with an expiry time | Multi-document transaction, scheduled job | One document holds everything needed |
| Photos | GridFS | Cloudinary, S3 | No extra account. A file store with a CDN would be better at scale. |
| Styling | CSS Modules | Tailwind, UI library | Shows the layout work itself |

## 15. Non-Functional Requirements

| Area | Target | How |
|---|---|---|
| Correctness | An item is never sold twice | Atomic reservation, idempotent finalize |
| Security | No secrets in the browser | Only `NEXT_PUBLIC_` values are public |
| Speed | Browse query under 50 ms in the database | Compound indexes |
| Usability | Works from 360 px, with a keyboard, with visible errors | Mobile-first CSS, labelled inputs |

## 16. Future Improvements

- Automatic refunds and seller payouts.
- Email verification and password reset.
- Redis adapter for several backend instances.
- CDN for photos.
