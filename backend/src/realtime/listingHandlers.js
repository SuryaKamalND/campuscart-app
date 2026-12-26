import { objectId } from '../schemas/index.js';

const MAX_WATCHED = 5;

export function registerListingHandlers(socket) {
  socket.on('listing:watch', (listingId) => {
    if (!objectId.safeParse(listingId).success) return;
    const watched = [...socket.rooms].filter((room) => room.startsWith('listing:'));
    if (watched.length < MAX_WATCHED) socket.join(`listing:${listingId}`);
  });
  socket.on('listing:unwatch', (listingId) => socket.leave(`listing:${listingId}`));
}
