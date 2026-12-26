// CONCEPT: WebSocket / real-time communication (chat)
import { MessageInput, objectId } from '../schemas/index.js';
import { findOwnConversation, sendMessage } from '../services/conversationService.js';
import { AppError } from '../utils/AppError.js';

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
