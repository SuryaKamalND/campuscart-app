// CONCEPT: Backend deployment (port from the host, health check, graceful shutdown)
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { startRealtime } from './realtime/index.js';

await mongoose.connect(env.MONGO_URI, { serverSelectionTimeoutMS: 10_000 });
await Promise.all(Object.values(mongoose.models).map((model) => model.init())); // indexes exist before the first request

const server = createServer(createApp());
const io = startRealtime(server);
server.listen(env.PORT, '0.0.0.0', () => console.log(`CampusCart API on port ${env.PORT}`));

// Render sends SIGTERM before it replaces the server with a new version.
async function shutdown(signal) {
  console.log(`${signal}: shutting down`);
  setTimeout(() => process.exit(1), 10_000).unref(); // if something hangs
  await io.close(); // closes the sockets and the HTTP server
  await mongoose.disconnect();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
