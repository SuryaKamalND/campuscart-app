# CampusCart: Real-Time Student Marketplace

Students sell used books, electronics and cycles to other students. Pages come ready-made from the server, buyers and sellers chat live, and everyone who has an item open sees at once when it is reserved or sold. Payments use Razorpay in test mode, so no real money moves.

**Stack:** Next.js 16 and React 19 · Express 5 · MongoDB with Mongoose · Socket.IO · Razorpay (test mode) · Google login · Zod · Vitest and Supertest

**Live site:** https://campuscart-app-psi.vercel.app (the free backend sleeps when nobody uses it, so the first visit can take about a minute)

Docs: [PRD.md](PRD.md) · [HLD.md](HLD.md) · [LLD.md](LLD.md) · [CONCEPTS.md](CONCEPTS.md)

## Run it

You need Node.js 24 and Docker. Newer Node versions also work, npm only shows a warning.

```bash
docker compose up -d --wait         # MongoDB on port 27018

cd backend
cp .env.example .env                # fill in JWT_SECRET, the file shows how to create one
npm install
npm run seed                        # demo users and items, only into an empty database
npm start                           # http://localhost:4000

cd ../frontend                      # in a second terminal
cp .env.example .env.local
npm install
npm run dev                         # http://localhost:3000
```

The seed prints two demo logins. To make one of them an admin: `npm run make-admin -- asha@example.com`.

**Google login and payments** need your own keys in `backend/.env`, or in Render for the live site. Without them the rest of the app works, and those two buttons say that they aren't set up.

- Google Cloud Console → OAuth client (web) with the redirect address `http://localhost:3000/api/auth/google/callback`
- Razorpay dashboard in **test mode** → API keys. Turn on automatic capture. Keys that don't start with `rzp_test_` are refused.

## Pages

| Page | What it does |
|---|---|
| `/` | Browse, search and filter |
| `/listings/[id]` | Item with live status, Buy and Chat |
| `/sell` | Create or edit a listing with up to 3 photos |
| `/messages` | Live chat |
| `/orders`, `/dashboard` | Purchases; own items and sales statistics |
| `/admin` | Statistics, orders that need a refund, ban users |

All API routes are in [LLD.md](LLD.md), section 18.

## Tests and the index demo

```bash
cd backend
npm test             # 46 tests against a real MongoDB (its own test database)
npm run explain      # the browse query with and without the index
```

The tests replace only the calls to Google's and Razorpay's servers. Signature checks, database and sockets are real. One test lets 20 buyers click Buy at the same moment: exactly one gets the item.

The browse query on 20,000 generated items reads 25 documents with the index and 20,000 without.

## Deploy

The frontend runs on Vercel at https://campuscart-app-psi.vercel.app, the backend on Render at https://campuscart-api-zt6p.onrender.com ([health check](https://campuscart-api-zt6p.onrender.com/api/health)), and the database on MongoDB Atlas. Google login and payments are switched off on the live site, because their keys are not set there.

The steps for MongoDB Atlas, Render (`render.yaml`) and Vercel are in [LLD.md](LLD.md), section 19.
