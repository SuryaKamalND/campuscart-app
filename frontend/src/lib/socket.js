// CONCEPT: WebSocket / real-time communication (browser side)
import { io } from 'socket.io-client';
import { clientApi } from './clientApi';

// The token lasts 60 seconds, so a new one is fetched for every connection and reconnection.
const getToken = () => clientApi('/auth/socket-token', { method: 'POST' }).then((r) => r.token, () => null);

export const createSocket = ({ loggedIn }) => io(process.env.NEXT_PUBLIC_SOCKET_URL, {
  transports: ['websocket'],
  auth: async (done) => done({ token: loggedIn ? await getToken() : null }),
});
