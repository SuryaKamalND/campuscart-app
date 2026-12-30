# Low-Level Design (LLD)

## CampusCart: Real-Time Student Marketplace

Related documents: [PRD.md](PRD.md) · [HLD.md](HLD.md)

The code blocks below are copied from the source files.

---

## 1. Folder Structure

```
campuscart/
├── .gitignore                       # node_modules, .env*, .next
├── README.md  CONCEPTS.md  PRD.md  HLD.md  LLD.md
├── docker-compose.yml               # MongoDB for your own computer
├── render.yaml                      # CONCEPT: Backend deployment
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── scripts/                     # makeAdmin.js, seed.js, explain.js
│   ├── tests/                       # config, auth, listings, orders, realtime (real MongoDB, fake Razorpay and Google)
│   └── src/
│       ├── server.js                # http + Socket.IO + graceful shutdown
│       ├── app.js                   # middleware order, routes
│       ├── config/env.js
│       ├── auth/
│       │   ├── passwords.js         # CONCEPT: Password hashing
│       │   ├── tokens.js            # CONCEPT: JWT
│       │   └── google.js            # CONCEPT: OAuth
│       ├── middleware/
│       │   ├── requireAuth.js
│       │   ├── requireRole.js       # CONCEPT: Role-based checks
│       │   ├── validate.js
│       │   ├── upload.js            # CONCEPT: File upload
│       │   ├── limiters.js          # wrong passwords, photo uploads
│       │   └── errorHandler.js
│       ├── models/                  # CONCEPT: Embedding vs referencing, indexes
│       │   └── User.js Listing.js Conversation.js Message.js Order.js
│       ├── schemas/                 # CONCEPT: Input sanitization (Zod)
│       ├── payments/razorpay.js     # CONCEPT: Payment gateway
│       ├── realtime/
│       │   ├── index.js             # CONCEPT: WebSocket
│       │   ├── listingHandlers.js
│       │   └── chatHandlers.js
│       ├── services/                # auth, googleLogin, listing, image, conversation, order, stats, admin
│       ├── routes/                  # index.js, auth.js
│       └── utils/                   # AppError, cleanText, escapeRegex, detectImageType
└── frontend/
    ├── .env.example
    ├── next.config.mjs              # forwards /api/*, security headers
    ├── package.json
    ├── vercel.json                  # runs the pages in Singapore, near the backend
    └── src/
        ├── app/
        │   ├── layout.jsx  globals.css  not-found.jsx  error.jsx
        │   ├── page.jsx             # CONCEPT: SSR
        │   ├── listings/[id]/page.jsx   # CONCEPT: SSR
        │   └── sell/ messages/ orders/ dashboard/ admin/ login/ register/
        ├── components/              # Header, LogoutButton, ListingCard, ListingActions, Filters, Field, AuthForm, SellForm,
        │                            # Messages, ChatWindow, LiveStatus, BuyButton, Stats, AdminUsers + *.module.css
        └── lib/
            ├── serverApi.js         # fetch used by server components
            ├── clientApi.js         # fetch used in the browser
            ├── schemas.js           # CONCEPT: Form validation
            ├── useForm.js
            ├── money.js  options.js  shrinkImage.js  ApiError.js
            └── socket.js
```

## 2. Environment Variables

```
# backend/.env.example
PORT=4000
MONGO_URI=mongodb://127.0.0.1:27018/campuscart
# At least 32 characters. Create one with:
# node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
JWT_SECRET=
CLIENT_ORIGIN=http://localhost:3000

# Optional: without them, Google login and Buy are switched off, also on the live site.
# Fill in all keys of a feature or none.
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=

# frontend/.env.example
# Backend address, used only by the Next.js server
API_URL=http://127.0.0.1:4000
# Backend address for the WebSocket. NEXT_PUBLIC_ values are visible to everyone.
NEXT_PUBLIC_SOCKET_URL=http://localhost:4000
```

`config/env.js` checks everything at startup: required values exist, `JWT_SECRET` is long enough, and the Razorpay key begins with `rzp_test_`. The Google and Razorpay values may be empty; then those two features answer that they aren't set up, and the rest works. Filling in only some keys of a feature stops the server, because that is always a mistake.

## 3. Models

### User

```js
const userSchema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 60 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, select: false }, // missing for Google-only users; never loaded unless asked for
  googleId: { type: String },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  banned: { type: Boolean, default: false },
  tokenVersion: { type: Number, default: 0 }, // increasing it makes all older tokens invalid
}, { timestamps: true });

// Unique only where it exists: many users have no googleId
userSchema.index({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });

export const User = mongoose.model('User', userSchema);
```

`select: false` keeps the hash out of every query unless it is asked for by name.

### Listing

```js
const { ObjectId } = mongoose.Schema.Types;

export const CATEGORIES = ['books', 'electronics', 'furniture', 'cycles', 'clothing', 'other'];
export const CONDITIONS = ['new', 'good', 'used'];

const imageSchema = new mongoose.Schema({ fileId: { type: ObjectId, required: true }, alt: String }, { _id: false });
const reservationSchema = new mongoose.Schema({ order: ObjectId, buyer: ObjectId, until: Date }, { _id: false });

const listingSchema = new mongoose.Schema({
  // REFERENCED: one seller has many listings, and a name change happens in one place
  seller: { type: ObjectId, ref: 'User', required: true },
  title: { type: String, required: true, maxlength: 80 },
  description: { type: String, required: true, maxlength: 1000 },
  category: { type: String, enum: CATEGORIES, required: true },
  condition: { type: String, enum: CONDITIONS, required: true },
  pricePaise: { type: Number, required: true, min: 100, max: 10_000_000 },
  // EMBEDDED: at most 3, always shown with the listing, belong to nothing else
  images: { type: [imageSchema], validate: (v) => v.length >= 1 && v.length <= 3 },
  status: { type: String, enum: ['available', 'reserved', 'sold', 'removed'], default: 'available' },
  // EMBEDDED: must change together with the status, in one atomic update
  reservation: { type: reservationSchema },
}, { timestamps: true });

// Equality fields first, then the sort field: Mongo reads the newest matches directly from the index.
listingSchema.index({ status: 1, category: 1, createdAt: -1 });
listingSchema.index({ status: 1, createdAt: -1 });
listingSchema.index({ seller: 1, createdAt: -1 });
listingSchema.index({ title: 'text', description: 'text' }, { weights: { title: 5, description: 1 } });

export const Listing = mongoose.model('Listing', listingSchema);
```

### Conversation and Message

```js
const { ObjectId } = mongoose.Schema.Types;

const conversationSchema = new mongoose.Schema({
  listing: { type: ObjectId, ref: 'Listing', required: true },
  buyer: { type: ObjectId, ref: 'User', required: true },
  seller: { type: ObjectId, ref: 'User', required: true },
  // EMBEDDED COPY: the conversation list would otherwise need one more query per conversation
  lastMessage: { type: new mongoose.Schema({ text: String, sender: ObjectId, at: Date }, { _id: false }) },
}, { timestamps: true });

conversationSchema.index({ listing: 1, buyer: 1 }, { unique: true }); // one chat per buyer and item
conversationSchema.index({ buyer: 1, updatedAt: -1 });
conversationSchema.index({ seller: 1, updatedAt: -1 });

export const Conversation = mongoose.model('Conversation', conversationSchema);

// REFERENCED, in their own collection: a chat can grow without limit,
// one document can't be larger than 16 MB, and messages are loaded page by page.
const messageSchema = new mongoose.Schema({
  conversation: { type: ObjectId, ref: 'Conversation', required: true },
  sender: { type: ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, maxlength: 1000 },
  clientId: { type: String, required: true }, // made in the browser, so a retry can be recognized
}, { timestamps: { createdAt: true, updatedAt: false } });

messageSchema.index({ conversation: 1, _id: -1 });
messageSchema.index({ conversation: 1, sender: 1, clientId: 1 }, { unique: true });

export const Message = mongoose.model('Message', messageSchema);
```

### Order

```js
const { ObjectId } = mongoose.Schema.Types;

const orderSchema = new mongoose.Schema({
  buyer: { type: ObjectId, ref: 'User', required: true },
  seller: { type: ObjectId, ref: 'User', required: true },
  listing: { type: ObjectId, ref: 'Listing', required: true },
  // EMBEDDED SNAPSHOT: a receipt shows what was bought, even if the listing changes later
  item: { title: String, category: String, pricePaise: Number },
  status: { type: String, enum: ['created', 'paid', 'failed', 'needs_refund'], default: 'created' },
  razorpayOrderId: String,
  razorpayPaymentId: String,
  paidAt: Date,
}, { timestamps: true });

orderSchema.index({ seller: 1, status: 1, paidAt: -1 });
orderSchema.index({ buyer: 1, createdAt: -1 });
orderSchema.index({ razorpayOrderId: 1 }, { unique: true, partialFilterExpression: { razorpayOrderId: { $type: 'string' } } });

export const Order = mongoose.model('Order', orderSchema);
```

## 4. Middleware Order (`app.js`)

```js
// Second defence against NoSQL injection, after the Zod schemas: objects like { $ne: null }
// inside a filter lose their power. Filters we write ourselves are marked with mongoose.trusted().
mongoose.set('sanitizeFilter', true);

export function createApp() {
  const app = express();
  app.use(helmet());

  // BEFORE express.json: the signature covers the exact bytes, which parsing would throw away.
  app.post('/api/webhooks/razorpay', express.raw({ type: 'application/json', limit: '200kb' }), async (req, res) => {
    await handleWebhook(req.body, req.get('x-razorpay-signature'));
    res.json({ ok: true });
  });

  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());
  app.use('/api', routes);
  app.use((req, res) => res.status(404).json({ error: { message: 'Not found' } }));
  app.use(errorHandler);
  return app;
}
```

The webhook signature is calculated over the exact bytes Razorpay sent. Once `express.json` has parsed the body, those bytes are gone, so this route comes first and uses the raw body.

`sanitizeFilter` also blocks operators in our **own** filters when they are nested in a field value. Filters built by our code, never from user objects, are wrapped in `mongoose.trusted({ $lt: now })`.

## 5. Password Login

### `auth/passwords.js`

```js
const COST = 12; // 2^12 rounds: slow on purpose, so guessing is expensive

// bcrypt creates a random salt for every hash and stores it inside the hash.
export const hashPassword = (plain) => bcrypt.hash(plain, COST);
export const checkPassword = (plain, hash) => bcrypt.compare(plain, hash);

// Compared when the email doesn't exist, so the response takes equally long
// and doesn't reveal which emails are registered.
export const DUMMY_HASH = bcrypt.hashSync('no account has this password', COST);
```

Rules for passwords: 10 to 72 **bytes**. Bcrypt ignores everything after 72 bytes, so longer ones are refused instead of being cut silently.

### `services/authService.js`

```js
export async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const correct = await checkPassword(password, user?.passwordHash ?? DUMMY_HASH); // same work either way
  if (!user?.passwordHash || !correct) throw new AppError(401, 'Wrong email or password');
  if (user.banned) throw new AppError(403, 'This account is banned');
  return user;
}
```

`register` picks `name`, `email` and `password` only. A duplicate email gives error `11000` → 409.

`loginLimiter`: 10 failed attempts per email address per 15 minutes, then 429. It counts by email because requests arrive through Vercel, so the address the backend sees isn't the user's.

## 6. JWT (`auth/tokens.js`)

```js
const sign = (user, audience, expiresIn) => jwt.sign(
  { tv: user.tokenVersion }, // readable by anyone who has the token, so nothing secret goes in
  env.JWT_SECRET,
  { subject: user.id, audience, expiresIn, algorithm: 'HS256' },
);

export const signSession = (user) => sign(user, 'api', '2h');
export const signSocketToken = (user) => sign(user, 'socket', '60s');

// Throws if the token was changed, has expired, or was made for another purpose.
// The algorithm is fixed, so an attacker can't choose a weaker one.
export const verifyToken = (token, audience) => jwt.verify(token, env.JWT_SECRET, { audience, algorithms: ['HS256'] });

// httpOnly: page scripts can't read it. sameSite lax: other sites can't send it with their POSTs.
export const COOKIE = { httpOnly: true, secure: env.isProduction, sameSite: 'lax', path: '/' };
export const SESSION_MS = 2 * 60 * 60 * 1000;
```

### `middleware/requireAuth.js`

```js
export async function requireAuth(req, res, next) {
  let payload;
  try {
    payload = verifyToken(req.cookies.session, 'api');
  } catch {
    throw new AppError(401, 'Please log in');
  }
  const user = await User.findById(payload.sub);
  if (!user) throw new AppError(401, 'Please log in again');
  if (user.banned) throw new AppError(403, 'This account is banned'); // before the version check: a ban changes both
  if (user.tokenVersion !== payload.tv) throw new AppError(401, 'Please log in again');
  req.user = user;
  next();
}
```

Express 5 passes errors from async middleware to `errorHandler` by itself.

A JWT has three parts, `header.payload.signature`. The signature proves that the first two weren't changed. It doesn't hide them.

## 7. Roles and Ownership

```js
// 401 = we don't know who you are. 403 = we know, and you aren't allowed.
// Always used after requireAuth, which sets req.user.
export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) throw new AppError(403, 'You are not allowed to do this');
  next();
};

// routes/index.js: one line protects every admin route
admin.use(requireAuth, requireRole('admin'));
```

Ownership is part of the query, so there is no gap between checking and changing:

```js
// Ownership and status are part of the update itself, so nothing can change between a check and the update.
async function updateOwn(userId, id, changes) {
  const listing = await Listing.findOneAndUpdate(
    { _id: id, seller: userId, status: 'available' }, { $set: changes }, { new: true, runValidators: true },
  );
  if (listing) return;
  const existing = await Listing.findById(id);
  if (!existing || existing.status === 'removed') throw new AppError(404, 'Listing not found');
  if (!existing.seller.equals(userId)) throw new AppError(403, 'This is not your listing');
  throw new AppError(409, `This listing is ${existing.status} and can't be changed`);
}
```

**Ban:** set `banned: true`, increase `tokenVersion`, and call `io.in('user:' + id).disconnectSockets(true)`. An admin can't ban themselves.

## 8. Google Login

`auth/google.js` wraps `OAuth2Client` from `google-auth-library`.

| Step | Code |
|---|---|
| `GET /google` | Create `state` (32 random bytes) and a PKCE verifier. Store both in one HttpOnly cookie for 10 minutes. Redirect with scope `openid email profile` and `code_challenge_method: S256`. |
| `GET /google/callback` | Compare `state` with the cookie and delete the cookie. Exchange `code` with the verifier. Call `verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID })`. Require `email_verified`. |

The redirect address is `${CLIENT_ORIGIN}/api/auth/google/callback`, which goes through the frontend's forwarding, so the cookie is set on the right site.

```js
export async function findOrCreateGoogleUser({ sub, email, name }) {
  const known = await User.findOne({ googleId: sub }); // sub never changes; an email address can
  if (known) return known;

  // Emails aren't verified at password sign-up, so a stranger may have registered this address first.
  // Google has verified the owner: the old password and all old sessions stop working.
  const linked = await User.findOneAndUpdate(
    { email: email.toLowerCase(), googleId: mongoose.trusted({ $exists: false }) },
    { $set: { googleId: sub }, $unset: { passwordHash: 1 }, $inc: { tokenVersion: 1 } },
    { new: true },
  );
  return linked ?? User.create({ googleId: sub, email, name: cleanText(name).slice(0, 60) || 'Student' });
}
```

Banned users are refused after this step too. If the user cancels, Google sends `error=access_denied` and the app returns to `/login` with a message.

## 9. Input Schemas and Cleaning

```js
const text = (min, max) => z.string().max(max * 4).transform(cleanText).pipe(z.string().min(min).max(max));
export const objectId = z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid id');
const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address'));
const paise = z.coerce.number().int().min(0).max(10_000_000);

export const RegisterBody = z.object({
  name: text(2, 60),
  email,
  // bcrypt ignores everything after 72 BYTES, so longer passwords are refused, not cut silently
  password: z.string().min(10, 'Use at least 10 characters')
    .refine((p) => Buffer.byteLength(p) <= 72, 'Use at most 72 characters'),
});
export const LoginBody = z.object({ email, password: z.string().min(1).max(200) });

export const ListingBody = z.object({
  title: text(3, 80),
  description: text(10, 1000),
  category: z.enum(CATEGORIES),
  condition: z.enum(CONDITIONS),
  pricePaise: z.number().int().min(100).max(10_000_000),
  imageIds: z.array(objectId).min(1, 'Add at least one photo').max(3, 'At most 3 photos'),
});
export const ListingPatch = ListingBody.partial().refine((b) => Object.keys(b).length > 0, 'Nothing to change');

export const BrowseQuery = z.object({
  q: z.string().trim().max(60).optional().transform((q) => q || undefined),
  category: z.enum(CATEGORIES).optional(),
  minPaise: paise.optional(),
  maxPaise: paise.optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
});

export const MessagesQuery = z.object({ before: objectId.optional(), after: objectId.optional() });
export const MessageInput = z.object({ conversationId: objectId, text: text(1, 1000), clientId: z.uuid() });
export const VerifyBody = z.object({ paymentId: z.string().regex(/^pay_\w{1,40}$/), signature: z.string().max(200) });
export const BanBody = z.object({ banned: z.boolean() });
export const UserQuery = z.object({ q: z.string().trim().min(1).max(60) });
```

- `cleanText`: normalizes Unicode (NFC), removes control characters except line breaks, and trims. It doesn't remove `<` or `>`, because "price < 500" is ordinary text and React escapes it.
- `validate` stores results in `req.valid`, because `req.query` can't be replaced in Express 5.
- `?category[$ne]=books` or an object in a login field fails `z.enum` / `z.string` → 400.

## 10. Browse (`services/listingService.js`)

```js
// Puts items whose buyer never paid back into the list
const releaseExpired = () => Listing.updateMany(
  { status: 'reserved', 'reservation.until': trusted({ $lt: new Date() }) },
  { $set: { status: 'available' }, $unset: { reservation: 1 } },
);

export async function browse({ q, category, minPaise, maxPaise, page }) {
  await releaseExpired();
  const filter = { status: 'available' };
  if (category) filter.category = category;
  if (minPaise !== undefined || maxPaise !== undefined) {
    filter.pricePaise = trusted({
      ...(minPaise !== undefined && { $gte: minPaise }),
      ...(maxPaise !== undefined && { $lte: maxPaise }),
    });
  }
  if (q) filter.$text = trusted({ $search: q }); // q is a checked string

  const rows = await Listing.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * PAGE_SIZE)
    .limit(PAGE_SIZE + 1) // one extra row tells us whether there is a next page
    .select('title pricePaise category condition status images')
    .lean();
  return { items: rows.slice(0, PAGE_SIZE).map(presentCard), page, hasNext: rows.length > PAGE_SIZE };
}
```

A listing whose reservation expired still says `reserved` in the database until someone opens the browse page, which first runs `releaseExpired()`. Until then `GET /api/listings/:id` already reports it as available, and the Buy query accepts it. No timer or scheduled job is needed.

## 11. Photo Upload

### `middleware/upload.js`

```js
// The file stays in memory (at most 1 MB) until its real type is checked. Nothing touches the disk.
export const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024, files: 1, fields: 0 },
}).single('image');

// routes/index.js
routes.post('/images', requireAuth, uploadLimiter, uploadImage, async (req, res) => {
  res.status(201).json(await saveImage(req.user._id, req.file));
});
```

### `utils/detectImageType.js`

| Type | First bytes |
|---|---|
| JPEG | `FF D8 FF` |
| PNG | `89 50 4E 47 0D 0A 1A 0A` |
| WebP | `RIFF` at 0 and `WEBP` at 8 |

The type sent by the browser is ignored, because anyone can change it. SVG isn't accepted because it can contain scripts.

The browser first shrinks a photo to at most 1280 pixels and saves it as JPEG (`lib/shrinkImage.js`). Phone photos then fit under 1 MB, and hidden data such as the GPS position is gone.

`saveImage` writes the bytes to GridFS with metadata `{ owner, contentType }`. When a listing is created, the service checks that every image id exists and belongs to the user. `GET /api/images/:id` streams the file with the stored type, `nosniff` and `Cache-Control: public, max-age=31536000, immutable`.

Errors: too large → 413, wrong type → 415, no file → 400, more than 30 photos in an hour → 429.

## 12. Payments (`services/orderService.js`)

### 12.1 Reserve and create the order

```js
export async function startOrder(userId, listingId) {
  const now = new Date();
  const orderId = new mongoose.Types.ObjectId();

  // One atomic step: MongoDB changes a document for one request at a time,
  // so only one buyer can match this filter.
  const listing = await Listing.findOneAndUpdate({
    _id: listingId,
    seller: trusted({ $ne: userId }),
    $or: [
      { status: 'available' },
      { status: 'reserved', 'reservation.until': trusted({ $lt: now }) },
    ],
  }, {
    $set: { status: 'reserved', reservation: { order: orderId, buyer: userId, until: new Date(now.getTime() + RESERVE_MS) } },
  }, { new: true });
  if (!listing) return resumeOrExplain(userId, listingId);

  try {
    const order = await Order.create({
      _id: orderId, buyer: userId, seller: listing.seller, listing: listing._id,
      item: { title: listing.title, category: listing.category, pricePaise: listing.pricePaise },
    });
    // The price comes from OUR database, never from the browser
    const payment = await createPaymentOrder({ amountPaise: listing.pricePaise, receipt: order.id });
    order.razorpayOrderId = payment.id;
    await order.save();
    emitListingStatus(listing.id, 'reserved');
    return paymentDetails(order);
  } catch (err) {
    await Listing.updateOne(
      { _id: listing._id, 'reservation.order': orderId }, // only if it is still ours
      { $set: { status: 'available' }, $unset: { reservation: 1 } },
    );
    await Order.updateOne({ _id: orderId }, { $set: { status: 'failed' } });
    if (err instanceof AppError) throw err;
    console.error('[payment] could not create an order:', err.error?.description ?? err.message);
    throw new AppError(502, 'Could not start the payment. Please try again.');
  }
}

async function resumeOrExplain(userId, listingId) {
  const listing = await Listing.findById(listingId);
  if (!listing || listing.status === 'removed') throw new AppError(404, 'Listing not found');
  if (listing.seller.equals(userId)) throw new AppError(403, "You can't buy your own item");
  if (listing.status === 'reserved' && listing.reservation.buyer.equals(userId)) {
    // The buyer closed the payment window and clicks Buy again: continue the same order
    const order = await Order.findOne({ _id: listing.reservation.order, status: 'created' });
    if (order?.razorpayOrderId) return paymentDetails(order);
  }
  throw new AppError(409, listing.status === 'sold' ? 'This item is already sold' : 'Someone else is buying this item right now');
}
```

### 12.2 Check the signature (`payments/razorpay.js`)

```js
let client;
function getClient() {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) throw new AppError(502, 'Payments are not set up yet');
  client ??= new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET });
  return client;
}

export const createPaymentOrder = ({ amountPaise, receipt }) =>
  getClient().orders.create({ amount: amountPaise, currency: 'INR', receipt });

export const fetchPayment = (paymentId) => getClient().payments.fetch(paymentId);

// Only Razorpay and we know the secret, so only Razorpay can create this signature.
// timingSafeEqual: the time it takes doesn't reveal how many characters were right.
export function validSignature(payload, signature, secret) {
  if (!secret) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(payload).digest('hex'));
  const given = Buffer.from(String(signature ?? ''));
  return expected.length === given.length && timingSafeEqual(expected, given);
}
```

| Caller | Payload | Secret |
|---|---|---|
| Browser result | `${order.razorpayOrderId}\|${paymentId}`, using the order id **from our database** | `RAZORPAY_KEY_SECRET` |
| Webhook | Raw request body, header `x-razorpay-signature` | `RAZORPAY_WEBHOOK_SECRET` |

After the signature, `verifyFromBrowser` also fetches the payment from Razorpay and requires `status === 'captured'`, the right amount and the right order id. Automatic capture is turned on in the Razorpay dashboard. If the payment is only `authorized`, the reply is `{ status: 'processing' }` and the webhook finishes it.

### 12.3 Finalize (idempotent)

```js
export async function finalizePaid(order, paymentId) {
  if (order.status !== 'created') return;
  const reservation = { order: order._id, buyer: order.buyer, until: new Date() };

  // 1. The listing first. If the server stops after this line, the next webhook completes step 2.
  const listing = await Listing.findOneAndUpdate({
    _id: order.listing,
    $or: [
      { 'reservation.order': order._id, status: trusted({ $in: ['reserved', 'sold'] }) },
      { status: 'available' }, // the reservation expired, but nobody else took the item
    ],
  }, { $set: { status: 'sold', reservation } }, { new: true });

  // 2. Only an unfinished order changes. No listing means that someone else has the item.
  await Order.updateOne(
    { _id: order._id, status: 'created' },
    { $set: { status: listing ? 'paid' : 'needs_refund', razorpayPaymentId: paymentId, paidAt: new Date() } },
  );
  if (listing) emitListingStatus(listing.id, 'sold');
}
```

| Situation | Result |
|---|---|
| Browser and webhook both arrive | The second one changes nothing |
| Webhook sent twice | Same |
| Reservation expired, nobody else took the item | Still sold to this buyer: the reservation still matches, or the item is `available` again |
| Reservation expired, someone else took it | `needs_refund`, shown to the admin |

The webhook replies 200 for events it doesn't use, 400 for a bad signature, and 500 if saving fails, so that Razorpay sends it again.

## 13. Real-Time

### 13.1 Server (`realtime/index.js`)

```js
let io;

export function startRealtime(httpServer) {
  io = new Server(httpServer, {
    transports: ['websocket'],
    maxHttpBufferSize: 10_000, // a chat message is small
    // CORS rules don't apply to WebSockets, so the origin is checked here.
    allowRequest: (req, decide) => decide(null, req.headers.origin === env.CLIENT_ORIGIN),
  });

  // Runs once per connection. The login cookie belongs to the frontend's site and isn't sent here,
  // so the browser brings a token that is valid for 60 seconds.
  io.use(async (socket, next) => {
    const { token } = socket.handshake.auth;
    if (!token) return next(); // visitors may watch listings, nothing else
    try {
      const { sub, tv } = verifyToken(token, 'socket');
      const user = await User.findById(sub);
      if (!user || user.banned || user.tokenVersion !== tv) throw new Error('refused');
      socket.data.userId = user.id;
      return next();
    } catch {
      return next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    if (socket.data.userId) socket.join(`user:${socket.data.userId}`);
    registerListingHandlers(socket);
    registerChatHandlers(io, socket);
  });
  return io;
}

// Everyone who has this listing open sees the change without a refresh.
export const emitListingStatus = (listingId, status) =>
  io?.to(`listing:${listingId}`).emit('listing:status', { listingId: String(listingId), status });

export const disconnectUser = (userId) => io?.in(`user:${userId}`).disconnectSockets(true);
```

CORS rules don't apply to WebSockets, so `allowRequest` compares the `Origin` header with `CLIENT_ORIGIN`.

### 13.2 Events

| Event | Direction | Data | Checks |
|---|---|---|---|
| `listing:watch` / `listing:unwatch` | Client → server | `listingId` | Valid id, at most 5 rooms per socket |
| `listing:status` | Server → room | `{ listingId, status }` | – |
| `conversation:join` | Client → server | `conversationId`, callback | Must be the buyer or seller |
| `message:send` | Client → server | `{ conversationId, text, clientId }`, callback | Zod, participant, 10 messages per 10 s |
| `message:new` | Server → room | message | – |
| `conversation:updated` | Server → `user:{id}` | `{ conversationId, lastMessage }` | – |

### 13.3 Sending (`realtime/chatHandlers.js`)

```js
const publicMessage = (err) => {
  if (err instanceof AppError) return err.message;
  if (err.name === 'ZodError') return 'Invalid message';
  console.error('[chat]', err.message);
  return 'Something went wrong';
};

// At most 10 messages in 10 seconds per connection
function createLimit(max = 10, windowMs = 10_000) {
  let times = [];
  return () => {
    const now = Date.now();
    times = times.filter((t) => now - t < windowMs);
    if (times.length >= max) throw new AppError(429, 'You are sending messages too fast');
    times.push(now);
  };
}

export function registerChatHandlers(io, socket) {
  const { userId } = socket.data;
  const countMessage = createLimit();

  socket.on('conversation:join', async (conversationId, reply) => {
    if (typeof reply !== 'function') return;
    try {
      await findOwnConversation(userId, objectId.parse(conversationId));
      await socket.join(`conversation:${conversationId}`);
      reply({ ok: true });
    } catch (err) {
      reply({ ok: false, error: publicMessage(err) });
    }
  });
  socket.on('conversation:leave', (conversationId) => socket.leave(`conversation:${conversationId}`));

  socket.on('message:send', async (payload, reply) => {
    if (typeof reply !== 'function') return;
    try {
      countMessage();
      const input = MessageInput.parse(payload);
      // Saved BEFORE it is sent on: if the server stops in between, the message isn't lost.
      const { message, conversation, isNew } = await sendMessage(userId, input);
      reply({ ok: true, message });
      if (!isNew) return;
      socket.to(`conversation:${conversation.id}`).emit('message:new', message);
      io.to(`user:${conversation.buyer}`).to(`user:${conversation.seller}`)
        .emit('conversation:updated', { conversationId: conversation.id, lastMessage: conversation.lastMessage });
    } catch (err) {
      reply({ ok: false, error: publicMessage(err) });
    }
  });
}
```

A missing `userId` is refused inside `sendMessage`. Joining a room isn't enough permission to write; each message is checked.

### 13.4 Client (`lib/socket.js`)

```js
// The token lasts 60 seconds, so a new one is fetched for every connection and reconnection.
const getToken = () => clientApi('/auth/socket-token', { method: 'POST' }).then((r) => r.token, () => null);

export const createSocket = ({ loggedIn }) => io(process.env.NEXT_PUBLIC_SOCKET_URL, {
  transports: ['websocket'],
  auth: async (done) => done({ token: loggedIn ? await getToken() : null }),
});
```

On each `connect` event, `ChatWindow` joins the conversation again and fetches `GET /messages?after=<last id>`. If the answer to a sent message gets lost, it sends the same message again with the same `clientId`, and the unique index prevents a second copy. Messages are stored by id, so a message received twice shows once.

## 14. Server-Side Rendering

### `lib/serverApi.js`

```js
// CONCEPT: Server-side rendering (data loading). This file runs only on the Next.js server.
import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError } from './ApiError';

export async function serverApi(path) {
  const session = (await cookies()).get('session')?.value;
  const res = await fetch(`${process.env.API_URL}/api${path}`, {
    cache: 'no-store', // a stored page could show a sold item as available
    headers: session ? { cookie: `session=${session}` } : {}, // only our own cookie is passed on
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body?.error?.message ?? 'The server had a problem', body?.error?.fields);
  }
  return res.json();
}

// cache(): several components of one page can ask, but only one request is made.
export const getMe = cache(async () => {
  if (!(await cookies()).has('session')) return null;
  try {
    return await serverApi('/auth/me');
  } catch (err) {
    if (err.status === 401 || err.status === 403) return null;
    throw err;
  }
});

export async function requireMe() {
  return (await getMe()) ?? redirect('/login');
}
```

### `app/listings/[id]/page.jsx`

```jsx
// CONCEPT: Server-side rendering: content and link preview come from the server;
// only LiveStatus (status, Buy, Chat) runs in the browser.
import { cache } from 'react';
import { notFound } from 'next/navigation';
import LiveStatus from '@/components/LiveStatus';
import { formatRupees } from '@/lib/money';
import { CATEGORIES, CONDITIONS } from '@/lib/options';
import { getMe, serverApi } from '@/lib/serverApi';
import styles from './page.module.css';

// Both functions below need the listing. cache() makes it one request.
const getListing = cache((id) => serverApi(`/listings/${encodeURIComponent(id)}`));

export async function generateMetadata({ params }) {
  const listing = await getListing((await params).id);
  if (!listing) return { title: 'Not found' };
  const title = `${listing.title} for ${formatRupees(listing.pricePaise)}`;
  const description = listing.description.slice(0, 150);
  return { title, description, openGraph: { title, description, images: [`/api/images/${listing.images[0].id}`] } };
}

export default async function ListingPage({ params }) {
  const [listing, me] = await Promise.all([getListing((await params).id), getMe()]);
  if (!listing) notFound();
  return (
    <div className={styles.page}>
      <div className={styles.photos}>
        {listing.images.map((image) => <img key={image.id} src={`/api/images/${image.id}`} alt={image.alt} />)}
      </div>
      <div className="card">
        <h1>{listing.title}</h1>
        <p className={styles.price}>{formatRupees(listing.pricePaise)}</p>
        <p className="muted">{CATEGORIES[listing.category]} · {CONDITIONS[listing.condition]} · Sold by {listing.seller.name}</p>
        {/* React shows this as text, so <script> in a description is harmless */}
        <p className={styles.description}>{listing.description}</p>
        <LiveStatus listing={listing} me={me} />
      </div>
    </div>
  );
}
```

`metadataBase` is set in `layout.jsx` so the preview photo gets a full address.

There is no `loading.jsx` on purpose. With it, Next.js starts sending the page before it knows whether the item exists, so a missing item would answer 200 instead of 404.

**How to prove it:** "View page source" shows the item titles, and the page still shows its content with JavaScript turned off.

### `next.config.mjs`

```js
// CONCEPT: Frontend deployment
// A wrong address stops the build here instead of breaking the live site.
for (const name of ['API_URL', 'NEXT_PUBLIC_SOCKET_URL']) {
  if (!/^https?:\/\/[^/\s]+$/.test(process.env[name] ?? '')) {
    throw new Error(`${name} must look like https://example.com, without a slash at the end. See .env.example`);
  }
}

export default {
  poweredByHeader: false,
  // The browser calls /api/... on OUR address and Next.js forwards it to the backend.
  // That keeps the login cookie first-party, and ordinary requests need no CORS.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${process.env.API_URL}/api/:path*` }];
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      ],
    }];
  },
};
```

## 15. Form Validation (`lib/schemas.js`, `lib/useForm.js`)

`useForm(schema, initialValues)` returns `{ values, errors, formError, submitting, formRef, setValue, handleSubmit, field }`. `field(name)` gives an input its value, events and ARIA attributes.

| When | What happens |
|---|---|
| Leaving a field | Only that field is checked |
| Typing in a field with an error | Checked again, so the message disappears once fixed |
| Submit | Everything is checked, and the first wrong field gets focus |
| Backend returns 400 | Its field errors appear next to the same fields |

- The price is typed in rupees and converted to paise with string handling. `19.99 * 100` isn't exactly `1999` in JavaScript.
- The space for each message is always reserved. Otherwise a message that appears while you press the button moves the button away, and the click is lost.
- Each input has a `<label>`, `aria-invalid`, and `aria-describedby` pointing at its message.
- Frontend checks are for comfort. The backend repeats all of them, because requests can be sent without the page.

## 16. Responsive CSS

```css
/* components/ListingCard.module.css */
/* minmax(0, 1fr): a long title can't push its column wider than the screen, plain 1fr would allow it */
.grid { display: grid; gap: .75rem; grid-template-columns: repeat(2, minmax(0, 1fr)); }
@media (min-width: 640px) { .grid { gap: 1rem; grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 1024px) { .grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
/* aspect-ratio keeps the space free, so the page doesn't jump when photos load */
.photo { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 8px; background: #eee; margin-bottom: .5rem; }

/* app/page.module.css: the filter sidebar on wide screens */
@media (min-width: 1024px) { .layout { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: var(--space); } }
```

- Colors, spacing and corner radius are CSS variables in `globals.css`.
- `minmax(0, 1fr)` lets a column shrink below a long title. Plain `1fr` can cause sideways scrolling.
- `aspect-ratio` reserves space, so the page doesn't jump when photos load.
- Buttons are at least 44 px tall, and inputs use 16 px text so phones don't zoom in.

## 17. Aggregation (`services/statsService.js`)

```js
const revenue = { sold: { $sum: 1 }, earnedPaise: { $sum: '$item.pricePaise' } };
const NOTHING = { sold: 0, earnedPaise: 0 };

export async function sellerStats(sellerId) {
  const [stats] = await Order.aggregate([
    // $match first: it uses the index { seller, status, paidAt } and later stages get less data.
    // aggregate() doesn't convert strings to ids by itself.
    { $match: { seller: new mongoose.Types.ObjectId(sellerId), status: 'paid' } },
    // $facet runs several small pipelines over the same matched orders
    { $facet: {
      totals: [{ $group: { _id: null, ...revenue } }, { $project: { _id: 0 } }],
      byMonth: [
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$paidAt', timezone: 'Asia/Kolkata' } }, ...revenue } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, month: '$_id', sold: 1, earnedPaise: 1 } },
      ],
      byCategory: [
        { $group: { _id: '$item.category', ...revenue } },
        { $sort: { sold: -1, _id: 1 } },
        { $project: { _id: 0, category: '$_id', sold: 1, earnedPaise: 1 } },
      ],
    } },
  ]);
  return { ...stats, totals: stats.totals[0] ?? NOTHING };
}

export async function adminStats() {
  const [stats] = await Order.aggregate([
    { $match: { status: 'paid' } },
    { $facet: {
      totals: [{ $group: { _id: null, ...revenue } }, { $project: { _id: 0 } }],
      topCategories: [
        { $group: { _id: '$item.category', ...revenue } },
        { $sort: { sold: -1, _id: 1 } },
        { $limit: 5 },
        { $project: { _id: 0, category: '$_id', sold: 1, earnedPaise: 1 } },
      ],
      topSellers: [
        { $group: { _id: '$seller', ...revenue } },
        { $sort: { earnedPaise: -1, _id: 1 } },
        { $limit: 5 },
        // $lookup after $limit: 5 lookups instead of one per seller. Only the name is read.
        { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user', pipeline: [{ $project: { name: 1 } }] } },
        { $unwind: '$user' },
        { $project: { _id: 0, name: '$user.name', sold: 1, earnedPaise: 1 } },
      ],
    } },
  ]);
  const refunds = await Order.find({ status: 'needs_refund' }).sort({ paidAt: 1 }).limit(50).lean();
  return {
    ...stats,
    totals: stats.totals[0] ?? NOTHING,
    needsRefund: refunds.map((o) => ({ id: String(o._id), title: o.item.title, pricePaise: o.item.pricePaise, paymentId: o.razorpayPaymentId })),
  };
}
```

`$lookup` reads only the name, so the password hash is never pulled in.

## 18. API Specification

| Route | Access | Body / query | Success | Errors |
|---|---|---|---|---|
| `POST /api/auth/register` | Public | `{ name, email, password }` | 201 user + cookie | 400, 409 |
| `POST /api/auth/login` | Public | `{ email, password }` | 200 user + cookie | 400, 401, 403, 429 |
| `POST /api/auth/logout` | Public | – | 204, cookie cleared | – |
| `GET /api/auth/me` | User | – | 200 user | 401 |
| `POST /api/auth/socket-token` | User | – | 200 `{ token }` | 401 |
| `GET /api/auth/google`, `/callback` | Public | – | 302 | 302 to `/login?error=…` |
| `GET /api/listings` | Public | `q, category, minPaise, maxPaise, page` | 200 `{ items, page, hasNext }` | 400 |
| `GET /api/listings/mine` | User | – | 200 list | 401 |
| `GET /api/listings/:id` | Public | – | 200 listing with seller name | 404 |
| `POST /api/listings` | User | `ListingBody` | 201 | 400, 401 |
| `PATCH /api/listings/:id` | Owner | Part of `ListingBody` | 200 | 400, 403, 404, 409 |
| `DELETE /api/listings/:id` | Owner | – | 204 (status `removed`) | 403, 404, 409 |
| `POST /api/images` | User | multipart `image` | 201 `{ id }` | 400, 413, 415, 429 |
| `GET /api/images/:id` | Public | – | 200 photo | 404 |
| `POST /api/listings/:id/conversations` | User, not the seller | – | 201, or 200 if it exists | 403, 404 |
| `GET /api/conversations` | User | – | 200 list | 401 |
| `GET /api/conversations/:id/messages` | Participant | `before` or `after` | 200, up to 50 | 404 |
| `POST /api/listings/:id/orders` | User, not the seller | – | 201 payment details | 403, 404, 409, 502 |
| `POST /api/orders/:id/verify` | Buyer | `{ paymentId, signature }` | 200 `{ status }` | 400, 404, 502 |
| `GET /api/orders` | User | – | 200 list | 401 |
| `POST /api/webhooks/razorpay` | Signature | Raw event | 200 | 400, 500 |
| `GET /api/stats/me` | User | – | 200 | 401 |
| `GET /api/admin/stats` | Admin | – | 200 | 401, 403 |
| `GET /api/admin/users` | Admin | `q` (name or email) | 200, up to 20 | 400, 403 |
| `PATCH /api/admin/listings/:id/remove` | Admin | – | 200 | 403, 404, 409 if reserved or sold |
| `PATCH /api/admin/users/:id/ban` | Admin | `{ banned }` | 200 | 400, 403, 404 |
| `GET /api/health` | Public | – | 200 `{ status, db }` | 503 |

`GET /api/listings/mine` is registered **before** `/:id`, otherwise "mine" would be read as an id.

## 19. Deployment

### `render.yaml`

```yaml
# CONCEPT: Backend deployment
services:
  - type: web
    name: campuscart-api
    runtime: node
    plan: free
    region: singapore
    rootDir: backend
    buildCommand: npm ci
    startCommand: node src/server.js
    healthCheckPath: /api/health
    envVars:
      - key: NODE_ENV
        value: production
      - key: JWT_SECRET
        generateValue: true
      - { key: MONGO_URI, sync: false }          # typed into Render, never committed
      - { key: CLIENT_ORIGIN, sync: false }
      # Optional, added by hand in Render: the GOOGLE_ and RAZORPAY_ keys from backend/.env.example
```

### Order of steps

1. **Atlas:** create a free cluster in Singapore, a database user with a generated password, and the network access entry `0.0.0.0/0` (HLD section 13 explains why). Copy the connection string and put `campuscart` between the last `/` and the `?`.
2. **Render:** New → Blueprint → this repository. Enter `MONGO_URI`, and `http://localhost:3000` as `CLIENT_ORIGIN` for now. Open `https://<backend>/api/health`; it should answer `{"status":"ok","db":true}`.
3. **Vercel:** import this repository with the root folder `frontend`. Set `API_URL` and `NEXT_PUBLIC_SOCKET_URL`, both to `https://<backend>`, and deploy.
4. **Render:** change `CLIENT_ORIGIN` to `https://<frontend>`. Until then live updates are refused, because the socket checks the origin.
5. **Demo data, optional:** run `npm run seed` in `backend/` with `MONGO_URI` set to the Atlas address. For a database on the internet it prints a random password.
6. **Google login, optional:** add both `GOOGLE_` keys in Render, and `https://<frontend>/api/auth/google/callback` in the Google Cloud console.
7. **Payments, optional:** add the three `RAZORPAY_` keys (test mode) in Render, and the webhook `https://<backend>/api/webhooks/razorpay` for `payment.captured`.
8. Go through the test checklist on the live site.

Both hosts deploy again on every push to `main`. `package.json` pins Node 24, because an open range such as `>=22` would jump to each new major version by itself.

`NEXT_PUBLIC_` values are fixed when the site is **built**. Changing one needs a new deploy. `next.config.mjs` stops the build when an address is missing or badly written.

### Graceful shutdown (`server.js`)

On `SIGTERM`: `io.close()` (this also closes the HTTP server), then `mongoose.disconnect()`, then exit. A 10-second timer forces the exit if something hangs.

## 20. Test Checklist

| # | Test | Expected |
|---|---|---|
| 1 | Register, look in the database | Hash starts with `$2b$12$`; no plain password |
| 2 | Two users with the same password | Different hashes |
| 3 | Log in with `{"email":{"$ne":null},"password":{"$ne":null}}` | 400 |
| 4 | Register with `"role":"admin"` | User has role `user` |
| 5 | Change one letter of the JWT | 401 |
| 6 | Use a socket token as the session cookie | 401 |
| 7 | 11 wrong passwords for one email | 429 |
| 8 | Google login with a changed `state` | Refused |
| 9 | Google login for an existing password account | Linked; the old password and old cookie stop working |
| 10 | Student opens `/api/admin/stats` | 403 |
| 11 | Edit someone else's listing | 403 |
| 12 | Ban a user who is online | Next request 403, socket disconnected |
| 13 | Description `<img src=x onerror=alert(1)>` | Shown as text |
| 14 | Text file renamed to `.jpg` | 415 |
| 15 | 2 MB photo | 413 |
| 16 | Use another user's image id | 400 |
| 17 | View source of `/` | Item titles are in the HTML |
| 18 | 20 users buy at the same moment | One 201, nineteen 409 |
| 19 | Verify with a wrong signature | 400, order not paid |
| 20 | Pay, then close the tab at once | Webhook marks it paid |
| 21 | Send the same webhook twice | One sale, no change the second time |
| 22 | Two browsers on one item, one starts buying | The other shows "Reserved" without a refresh |
| 23 | Read a chat you aren't part of | 404; joining the room is refused |
| 24 | Turn Wi-Fi off, receive a message, turn it on | Missed message appears, no duplicates |
| 25 | `npm run explain` | Browse query uses `IXSCAN` |
| 26 | Every page at 360, 768 and 1280 px | No sideways scrolling |
| 27 | Start with only one of the two Google keys | The server refuses to start and names the missing key |

## 21. Build Order

1. Backend: models, register/login, JWT, roles
2. Photos and listings → Next.js browse and item pages (SSR)
3. **Deploy both parts now**, then keep deploying after each step
4. Google login
5. Orders and Razorpay
6. Sockets: live status, then chat
7. Statistics, admin, indexes and `explain.js`
8. Forms and layout finishing, then the full checklist

## 22. Viva Cheat Sheet: Concept → Exact File

### Viva 2

| Concept | Show this | Be ready to explain |
|---|---|---|
| WebSocket | `realtime/index.js`, `chatHandlers.js`, `ChatWindow.jsx` | Handshake, rooms, save before send, reconnecting, why not polling or SSE |
| Server-side rendering | `app/listings/[id]/page.jsx`, view source | Server vs. client components, hydration, `no-store`, `generateMetadata`, SSR vs. SPA |
| Payment gateway | `orderService.js`, `payments/razorpay.js` | Price from the database, HMAC, webhook and raw body, idempotency, atomic reservation |
| Password hashing | `passwords.js`, `authService.js` | Hashing vs. encryption, salt, cost factor, 72-byte limit, dummy hash |
| JWT | `tokens.js`, `requireAuth.js` | Three parts, signed not encrypted, expiry, cookie flags, `tokenVersion`, audience |
| Role-based checks | `requireRole.js`, admin routes, ownership query | 401 vs. 403, role vs. ownership, why hiding buttons isn't enough |
| OAuth | `google.js`, `googleLoginService.js` | Code flow, `state`, PKCE, ID token checks, account linking |
| Input sanitization | `schemas/`, `cleanText.js`, tests 3, 4, 13 | NoSQL injection, XSS, validate vs. sanitize vs. escape, extra fields |
| Form validation | `schemas.js`, `useForm.js`, `SellForm.jsx` | When each check runs, showing backend errors, accessibility, why the backend repeats it |
| File upload | `upload.js`, `detectImageType.js`, `imageService.js` | Multipart, limits, checking real type, GridFS, safe headers |

### Viva 3

| Concept | Show this | Be ready to explain |
|---|---|---|
| Frontend deployment | `next.config.mjs`, `vercel.json`, live site | Build step, environment variables, `/api` forwarding, public variables |
| Responsive layout | `*.module.css`, `globals.css` | Mobile first, grid, breakpoints, `aspect-ratio`, `minmax(0, 1fr)` |
| Backend deployment | `render.yaml`, `server.js`, `config/env.js`, `/api/health` | `PORT`, secrets, health check, graceful shutdown, why not serverless |
| Embedding vs referencing | `models/` | The table in HLD section 8, 16 MB limit, snapshot, copied last message |
| Aggregation | `statsService.js` | Each stage, `$match` first, `$facet`, `$lookup` after `$limit` |
| Mongo indexing | `models/`, `scripts/explain.js` | ESR, compound prefix, text index, reading `explain()`, cost on writes |
