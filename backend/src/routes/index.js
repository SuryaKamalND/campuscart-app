import { Router } from 'express';
import mongoose from 'mongoose';
import { uploadLimiter } from '../middleware/limiters.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { uploadImage } from '../middleware/upload.js';
import { validateBody, validateId, validateQuery } from '../middleware/validate.js';
import { BanBody, BrowseQuery, ListingBody, ListingPatch, MessagesQuery, UserQuery, VerifyBody } from '../schemas/index.js';
import { findUsers, removeListing, setBanned } from '../services/adminService.js';
import { listConversations, listMessages, openConversation } from '../services/conversationService.js';
import { openImage, saveImage } from '../services/imageService.js';
import { browse, createListing, getListing, listMine, removeOwnListing, updateListing } from '../services/listingService.js';
import { listOrders, startOrder, verifyFromBrowser } from '../services/orderService.js';
import { adminStats, sellerStats } from '../services/statsService.js';
import { authRoutes } from './auth.js';

// Express 5 passes errors of async handlers to the error handler by itself.
export const routes = Router();
routes.param('id', validateId);

routes.get('/health', (req, res) => {
  const db = mongoose.connection.readyState === 1;
  res.status(db ? 200 : 503).json({ status: db ? 'ok' : 'down', db });
});

routes.use('/auth', authRoutes);

// Listings. "/mine" comes before "/:id", otherwise "mine" would be read as an id.
routes.get('/listings', validateQuery(BrowseQuery), async (req, res) => res.json(await browse(req.valid.query)));
routes.get('/listings/mine', requireAuth, async (req, res) => res.json(await listMine(req.user.id)));
routes.get('/listings/:id', async (req, res) => res.json(await getListing(req.params.id)));
routes.post('/listings', requireAuth, validateBody(ListingBody), async (req, res) => {
  res.status(201).json(await createListing(req.user.id, req.valid.body));
});
routes.patch('/listings/:id', requireAuth, validateBody(ListingPatch), async (req, res) => {
  res.json(await updateListing(req.user.id, req.params.id, req.valid.body));
});
routes.delete('/listings/:id', requireAuth, async (req, res) => {
  await removeOwnListing(req.user.id, req.params.id);
  res.status(204).end();
});

// Photos
routes.post('/images', requireAuth, uploadLimiter, uploadImage, async (req, res) => {
  res.status(201).json(await saveImage(req.user._id, req.file));
});
routes.get('/images/:id', async (req, res, next) => {
  const { contentType, length, stream } = await openImage(req.params.id);
  res.set({
    'Content-Type': contentType,
    'Content-Length': length,
    'X-Content-Type-Options': 'nosniff', // the browser must not guess another type
    'Cache-Control': 'public, max-age=31536000, immutable', // a photo with this id never changes
  });
  stream.on('error', next).pipe(res);
});

// Chat (new messages travel over the WebSocket, see realtime/)
routes.post('/listings/:id/conversations', requireAuth, async (req, res) => {
  const { id, created } = await openConversation(req.user.id, req.params.id);
  res.status(created ? 201 : 200).json({ id });
});
routes.get('/conversations', requireAuth, async (req, res) => res.json(await listConversations(req.user.id)));
routes.get('/conversations/:id/messages', requireAuth, validateQuery(MessagesQuery), async (req, res) => {
  res.json(await listMessages(req.user.id, req.params.id, req.valid.query));
});

// Orders (the webhook route is in app.js because it needs the raw body)
routes.post('/listings/:id/orders', requireAuth, async (req, res) => {
  res.status(201).json(await startOrder(req.user.id, req.params.id));
});
routes.post('/orders/:id/verify', requireAuth, validateBody(VerifyBody), async (req, res) => {
  res.json(await verifyFromBrowser(req.user.id, req.params.id, req.valid.body));
});
routes.get('/orders', requireAuth, async (req, res) => res.json(await listOrders(req.user.id)));

routes.get('/stats/me', requireAuth, async (req, res) => res.json(await sellerStats(req.user.id)));

// CONCEPT: Role-based authorization: one line protects every admin route
const admin = Router();
admin.param('id', validateId);
admin.use(requireAuth, requireRole('admin'));
admin.get('/stats', async (req, res) => res.json(await adminStats()));
admin.get('/users', validateQuery(UserQuery), async (req, res) => res.json(await findUsers(req.valid.query.q)));
admin.patch('/users/:id/ban', validateBody(BanBody), async (req, res) => {
  res.json(await setBanned(req.user, req.params.id, req.valid.body.banned));
});
admin.patch('/listings/:id/remove', async (req, res) => {
  await removeListing(req.params.id);
  res.json({ id: req.params.id, status: 'removed' });
});
routes.use('/admin', admin);
