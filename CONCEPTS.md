# Concepts: CampusCart

This repo is used for two vivas. All 25 required concepts are already cleared, so everything here is optional and counts in full.

## Viva 2 (10 concepts)

| Concept | Category | Points | Where it lives |
|---|---|---|---|
| WebSocket / real-time communication | System & Integration | 0.5 | `backend/src/realtime/`, `frontend/src/components/ChatWindow.jsx`, `LiveStatus.jsx` |
| Server-side rendering | System & Integration | 0.5 | `frontend/src/app/page.jsx`, `frontend/src/app/listings/[id]/page.jsx`, `frontend/src/lib/serverApi.js` |
| Payment gateway integration | System & Integration | 0.5 | `backend/src/services/orderService.js`, `backend/src/payments/razorpay.js`, `frontend/src/components/BuyButton.jsx` |
| Password hashing | Auth & Security | 0.2 | `backend/src/auth/passwords.js`, `backend/src/services/authService.js` |
| JWT issuance & verification | Auth & Security | 0.2 | `backend/src/auth/tokens.js`, `backend/src/middleware/requireAuth.js` |
| Role-based authorization checks | Auth & Security | 0.2 | `backend/src/middleware/requireRole.js`, `backend/src/routes/index.js` |
| OAuth / 3rd-party login | Auth & Security | 0.2 | `backend/src/auth/google.js`, `backend/src/services/googleLoginService.js`, `backend/src/routes/auth.js` |
| Input sanitization & injection awareness | Auth & Security | 0.2 | `backend/src/schemas/index.js`, `backend/src/utils/cleanText.js`, `escapeRegex.js` |
| Form validation | Frontend | 0.2 | `frontend/src/lib/schemas.js`, `useForm.js`, `frontend/src/components/SellForm.jsx` |
| File upload handling | Backend & System Design | 0.2 | `backend/src/middleware/upload.js`, `backend/src/services/imageService.js`, `backend/src/utils/detectImageType.js` |

**Total: 2.9** (11.6 → 14.5)

## Viva 3 (6 concepts)

| Concept | Category | Points | Where it lives |
|---|---|---|---|
| Frontend deployment | Frontend | 0.2 | `frontend/next.config.mjs`, `frontend/vercel.json` |
| Responsive layout & styling competence | Frontend | 0.2 | `frontend/src/app/globals.css`, `frontend/src/components/*.module.css` |
| Backend deployment | Backend & System Design | 0.2 | `render.yaml`, `backend/src/server.js`, `backend/src/config/env.js`, `backend/tests/config.test.js` |
| Embedding vs referencing relationships | NoSQL (Mongo) | 0.2 | `backend/src/models/` |
| Aggregation pipelines | NoSQL (Mongo) | 0.2 | `backend/src/services/statsService.js` |
| Indexing for query performance (Mongo) | NoSQL (Mongo) | 0.2 | `backend/src/models/`, `backend/scripts/explain.js` |

The site is deployed: frontend https://campuscart-app-psi.vercel.app, backend https://campuscart-api-zt6p.onrender.com/api/health. The setup and the steps are in [LLD.md](LLD.md), section 19.

**Total: 1.2** (14.5 → 15.7, the maximum)

What to be ready to explain is in [LLD.md](LLD.md), section 22.
