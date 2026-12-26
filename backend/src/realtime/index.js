// CONCEPT: WebSocket / real-time communication
import { Server } from 'socket.io';
import { verifyToken } from '../auth/tokens.js';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { registerChatHandlers } from './chatHandlers.js';
import { registerListingHandlers } from './listingHandlers.js';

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
