import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { errorHandler } from './middleware/errorHandler.js';
import { routes } from './routes/index.js';
import { handleWebhook } from './services/orderService.js';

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
