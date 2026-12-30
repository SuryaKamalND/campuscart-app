# Product Requirements Document (PRD)

## CampusCart: Real-Time Student Marketplace

Prepared for Project Score viva · Project B (next vivas 2 and 3 of 3) · Concepts claimed: **16** · Points: **4.1** (all optional)

---

## 1. Problem Statement

Every semester, students sell textbooks, calculators, cycles and hostel furniture through crowded chat groups. Posts get buried within an hour, buyers ask "is this still available?" about things sold last week, two people agree to buy the same item, and payment is a promise.

CampusCart is a marketplace for one campus. Students list items with photos, buyers browse fast pages that also work as shared links, chat with the seller live, and pay online. The moment someone starts paying, the item is reserved for them, and everybody viewing it sees the status change without refreshing. Admins can remove bad listings and ban users.

Payments run in Razorpay **test mode**. No real money moves.

## 2. Project Goals

### Business Goals

- Make items easy to find and share.
- Never sell the same item twice.
- Give sellers and admins useful numbers.

### Technical Goals

- **Server-side render** the browse and item pages.
- Build live chat and live item status over **WebSockets**.
- Integrate a **payment gateway**, with verification on the server.
- Implement login properly: **password hashing**, **JWT**, **Google OAuth**, **role checks**.
- Treat all input as hostile: **sanitization** and safe **file uploads**.
- Design MongoDB documents deliberately (**embed or reference**), with **indexes** and **aggregation pipelines**.
- **Deploy** the frontend and backend to the internet.

## 3. Stakeholders & Users

| Role | Can do |
|---|---|
| Visitor (not logged in) | Browse and view items |
| Student (`user`) | Everything a visitor can, plus sell, chat, buy, see own statistics |
| Admin (`admin`) | Everything a student can, plus remove any listing, ban users, see site statistics |

Admins are created only by a script. There is no API that can make someone an admin.

### Future Scope

- Paying sellers automatically, ratings, several campuses.

## 4. User Stories

### Buyer

- As a buyer, I want pages to show items immediately, even on slow internet.
- As a buyer, I want a shared link to show the item's title, price and photo.
- As a buyer, I want to filter by category and price, and search by words.
- As a buyer, I want to chat with the seller and see replies instantly.
- As a buyer, I want the item held for me while I pay.
- As a buyer, I want to see at once when an item I'm viewing gets reserved or sold.

### Seller

- As a seller, I want to list an item with up to 3 photos.
- As a seller, I want form errors next to the field that is wrong, before I submit.
- As a seller, I want to see how much I sold, by month and category.

### User account

- As a user, I want to sign up with email and password, or with Google.
- As a user, I want to use the site comfortably on my phone.

### Admin

- As an admin, I want to remove a listing and ban a user, with effect right away.
- As an admin, I want to see totals, top categories and top sellers.

## 5. Scope & Workflow

### In Scope

- Email/password and Google login, logout, roles, bans
- Listings with photos, filters, search and pages
- One-to-one chat about a listing
- Live listing status
- Reserve and pay in Razorpay test mode, payment webhook
- Seller statistics and admin panel
- Responsive layout
- Deployment of both parts

### Out of Scope (v1)

- Real payments, payouts and automatic refunds
- Email verification and password reset by email
- Group chat, images in chat
- Delivery (buyer and seller meet on campus)

### Workflow

1. Seller logs in, uploads photos and creates a listing.
2. A buyer opens the browse page. The server sends finished HTML with the items.
3. Buyer opens an item and starts a chat. Messages arrive live.
4. Buyer clicks **Buy**. The backend reserves the item for 15 minutes and creates a Razorpay order.
5. Everyone viewing the item sees "Reserved".
6. Buyer pays in the Razorpay window using test details.
7. The backend verifies the payment. The item becomes "Sold" for everyone.
8. If the buyer closes the page after paying, Razorpay's webhook completes the order anyway.
9. If the buyer never pays, the item can be bought by someone else after 15 minutes.

## 6. Technical Overview

### Proposed Technology Stack

| Layer | Choice |
|---|---|
| Frontend | Next.js (App Router, JavaScript), CSS Modules |
| Backend | Node.js 24, Express 5 |
| Real-time | Socket.IO using the WebSocket transport |
| Database | MongoDB with Mongoose |
| Photo storage | MongoDB GridFS |
| Payments | Razorpay (test mode) |
| Login | `bcrypt`, `jsonwebtoken`, `google-auth-library` |
| Validation | Zod |
| Hosting | Vercel (frontend), Render (backend), MongoDB Atlas (database) |

### High-Level System Architecture

```
Browser
  │  pages (HTML)            │ /api/* (same address)        │ WebSocket
  ▼                          ▼                              ▼
Next.js on Vercel ── forwards /api/* ──►  Express + Socket.IO on Render
  └── server components fetch data ────►    ├── auth: bcrypt, JWT, Google OAuth
                                            ├── listings, images, conversations
                                            ├── orders ◄──► Razorpay (orders + webhook)
                                            ├── stats (aggregation pipelines)
                                            └── MongoDB Atlas (data + GridFS photos)
```

### External Services

| Service | Route used | Sent | Received and used for |
|---|---|---|---|
| Razorpay | `POST https://api.razorpay.com/v1/orders` | Amount in paise, currency, our order id | Razorpay order id, used to open the payment window |
| Razorpay | `GET /v1/payments/:id` | Payment id | Real status and amount, checked before marking an order paid |
| Razorpay → us | `POST /api/webhooks/razorpay` | – | Signed `payment.captured` event that completes the order |
| Google | OAuth authorization page | Client id, scopes, `state`, PKCE challenge | One-time `code` |
| Google | Token endpoint | `code`, client secret, PKCE verifier | ID token with the verified email |

## 7. Features & REST API Endpoints

| Feature | Concept(s) Demonstrated | REST Endpoint(s) |
|---|---|---|
| Sign up / log in / log out | Password hashing, JWT | `POST /api/auth/register`, `/login`, `/logout`, `GET /api/auth/me` |
| Google login | OAuth | `GET /api/auth/google`, `GET /api/auth/google/callback` |
| Browse and search | SSR, Mongo indexing, Input sanitization | `GET /api/listings` |
| View an item | SSR | `GET /api/listings/:id` |
| Create / edit / remove a listing | Form validation, Embedding vs. referencing | `POST /api/listings`, `PATCH` and `DELETE /api/listings/:id` |
| My listings | – | `GET /api/listings/mine` |
| Photos | File upload handling | `POST /api/images`, `GET /api/images/:id` |
| Chat | WebSocket, Embedding vs. referencing | `POST /api/listings/:id/conversations`, `GET /api/conversations`, `GET /api/conversations/:id/messages`, socket events |
| Socket login | JWT | `POST /api/auth/socket-token` |
| Buy | Payment gateway | `POST /api/listings/:id/orders`, `POST /api/orders/:id/verify`, `POST /api/webhooks/razorpay`, `GET /api/orders` |
| Seller statistics | Aggregation pipelines | `GET /api/stats/me` |
| Admin | Role-based checks, Aggregation | `GET /api/admin/stats`, `GET /api/admin/users`, `PATCH /api/admin/listings/:id/remove`, `PATCH /api/admin/users/:id/ban` |
| Health check | Backend deployment | `GET /api/health` |

### Frontend Pages

| Page | Rendering | What it does |
|---|---|---|
| `/` | Server | Browse, filter, search |
| `/listings/[id]` | Server, with live parts in the browser | Item, photos, live status, Buy, Chat |
| `/sell` | Browser form | Create a listing |
| `/messages` | Browser | Conversations and live chat |
| `/orders`, `/dashboard` | Server | Purchases; own listings and statistics |
| `/admin` | Server | Admin statistics and actions |
| `/login`, `/register` | Browser form | Email/password and Google |

## 8. Concepts: Where They're Demonstrated

| Concept | Where It's Demonstrated |
|---|---|
| WebSocket / real-time communication | `backend/src/realtime/`, `frontend/src/lib/socket.js`, `ChatWindow.jsx`, `LiveStatus.jsx` |
| Server-side rendering | `frontend/src/app/page.jsx`, `frontend/src/app/listings/[id]/page.jsx` |
| Payment gateway integration | `backend/src/services/orderService.js`, `backend/src/payments/razorpay.js`, `BuyButton.jsx` |
| JWT issuance & verification | `backend/src/auth/tokens.js`, `backend/src/middleware/requireAuth.js` |
| Password hashing | `backend/src/auth/passwords.js`, `backend/src/services/authService.js` |
| Role-based authorization checks | `backend/src/middleware/requireRole.js`, ownership checks in services |
| OAuth / 3rd-party login | `backend/src/auth/google.js`, `backend/src/services/googleLoginService.js` |
| Input sanitization & injection awareness | `backend/src/schemas/`, `backend/src/utils/cleanText.js`, `escapeRegex.js` |
| Frontend deployment | `frontend/next.config.mjs`, `frontend/vercel.json` |
| Backend deployment | `render.yaml`, `backend/src/server.js`, `backend/src/config/env.js` |
| Form validation | `frontend/src/lib/schemas.js`, `useForm.js`, `SellForm.jsx` |
| Responsive layout & styling | `frontend/src/app/globals.css`, `*.module.css` |
| File upload handling | `backend/src/middleware/upload.js`, `backend/src/services/imageService.js` |
| Embedding vs referencing | `backend/src/models/` |
| Aggregation pipelines | `backend/src/services/statsService.js` |
| Indexing for query performance (Mongo) | `backend/src/models/`, `backend/scripts/explain.js` |

## 9. HTTP Status Code Usage

| Status | When It's Used |
|---|---|
| 200 / 201 / 204 | Success / created / deleted or logged out |
| 302 Found | Google login redirects |
| 400 Bad Request | Invalid body, bad payment signature |
| 401 Unauthorized | Not logged in, wrong email or password, expired token |
| 403 Forbidden | Logged in but not allowed (not the owner, not an admin, banned) |
| 404 Not Found | Doesn't exist, or a conversation the user isn't part of |
| 409 Conflict | Email already used, item already reserved or sold |
| 413 Content Too Large | Photo over 1 MB |
| 415 Unsupported Media Type | File isn't really a JPEG, PNG or WebP |
| 429 Too Many Requests | Too many login attempts |
| 502 Bad Gateway | Razorpay or Google error |
| 503 Service Unavailable | Health check when the database is down |
| 500 Internal Server Error | Unexpected error |

## 10. Middleware & Cross-Cutting Concerns

- **requireAuth:** verifies the JWT cookie, loads the user, rejects banned users.
- **requireRole('admin'):** 403 for everyone else.
- **validate(schema):** Zod checks on body, query and params. Unknown fields are removed.
- **upload:** size, count and type limits for photos.
- **loginLimiter:** limits wrong passwords per email address.
- **uploadLimiter:** at most 30 photos per user and hour.
- **helmet:** safe default headers.
- **errorHandler:** one JSON error format, no stack traces sent to users.

## 11. Environment Variables & Secrets

### Backend (Render)

| Variable | Purpose |
|---|---|
| `PORT` | Set by Render |
| `MONGO_URI` | Atlas connection string |
| `JWT_SECRET` | At least 32 random bytes |
| `CLIENT_ORIGIN` | Frontend address, used for the socket origin check and redirects |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | OAuth credentials. Optional: without them Google login is off. |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | **Test** keys. Optional: without them Buy is off. The server refuses to start if the id doesn't begin with `rzp_test_`. |
| `RAZORPAY_WEBHOOK_SECRET` | Checks webhook signatures |

### Frontend (Vercel)

| Variable | Purpose |
|---|---|
| `API_URL` | Backend address, used on the server only |
| `NEXT_PUBLIC_SOCKET_URL` | Backend address for the WebSocket. `NEXT_PUBLIC_` values are visible to everyone, so secrets never go there. |

## 12. Risks & Assumptions

### Risks

- **Two buyers, one item.** Mitigation: a single atomic update reserves the item. Only one can succeed.
- **Fake "payment successful" messages.** Mitigation: signatures and the real payment status are checked on the server.
- **Payment arrives after the reservation expired and someone else bought the item.** Mitigation: the order is marked `needs_refund` and shown to the admin.
- **Harmful uploads.** Mitigation: size limit, check of the file's real type, random names, safe response headers.
- **Slow first request.** A free backend may sleep when idle. Mitigation: an error page with a "Try again" button, and opening the site a minute before a demo.
- **Free database space fills up with photos.** Mitigation: 1 MB per photo, 3 photos per listing.

### Assumptions

- One campus, one backend instance.
- All prices are in rupees, stored in paise as whole numbers.
- Razorpay test mode is enough; no business account is needed for a demo.

## 13. Success Metrics

- The browse page's HTML contains the items with JavaScript turned off.
- A chat message reaches the other user in under 500 ms while the backend is awake.
- 20 buyers clicking Buy at the same moment produce exactly one reservation.
- A payment completes correctly even if the browser is closed right after paying.
- The browse query uses an index and doesn't scan the whole collection.
- Every page works at 360 px width without sideways scrolling.

## 14. Project Score Concept Mapping & Points

### Viva 2 (10 concepts)

| Concept | Pts | Category |
|---|---|---|
| WebSocket / real-time communication | 0.5 | System & Integration |
| Server-side rendering | 0.5 | System & Integration |
| Payment gateway integration | 0.5 | System & Integration |
| Password hashing | 0.2 | Auth & Security |
| JWT issuance & verification | 0.2 | Auth & Security |
| Role-based authorization checks | 0.2 | Auth & Security |
| OAuth / 3rd-party login | 0.2 | Auth & Security |
| Input sanitization & injection awareness | 0.2 | Auth & Security |
| Form validation | 0.2 | Frontend |
| File upload handling | 0.2 | Backend & System Design |
| **Total** | **2.9** | |

### Viva 3 (6 concepts, same repository)

| Concept | Pts | Category |
|---|---|---|
| Frontend deployment | 0.2 | Frontend |
| Responsive layout & styling competence | 0.2 | Frontend |
| Backend deployment | 0.2 | Backend & System Design |
| Embedding vs referencing relationships | 0.2 | NoSQL (Mongo) |
| Aggregation pipelines | 0.2 | NoSQL (Mongo) |
| Indexing for query performance (Mongo) | 0.2 | NoSQL (Mongo) |
| **Total** | **1.2** | |

### Overall plan to the maximum score

| Step | Points | Running total |
|---|---|---|
| Already earned | 7.9 | 7.9 |
| 04) StudyPilot, viva 1 | 3.7 | 11.6 |
| **05) CampusCart, viva 2** | **2.9** | **14.5** |
| **05) CampusCart, viva 3** | **1.2** | **15.7** (maximum) |
