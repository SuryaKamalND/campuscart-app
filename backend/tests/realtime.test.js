import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { io as connect } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { signSession, signSocketToken } from '../src/auth/tokens.js';
import { Message } from '../src/models/Message.js';
import { startRealtime } from '../src/realtime/index.js';
import { api, app, createListing, createUser, useDatabase } from './helpers.js';

useDatabase();
let io;
let url;
const sockets = [];
beforeAll(async () => {
  const server = createServer(app);
  io = startRealtime(server);
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  url = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => sockets.splice(0).forEach((s) => s.disconnect()));
afterAll(() => io.close());

function open(token, origin = 'http://localhost:3000') {
  const socket = connect(url, { transports: ['websocket'], auth: { token }, extraHeaders: { origin }, reconnection: false, forceNew: true });
  sockets.push(socket);
  return new Promise((resolve, reject) => { socket.on('connect', () => resolve(socket)).on('connect_error', reject); });
}
const once = (socket, event) => new Promise((r) => { socket.once(event, r); });
const login = (who) => open(signSocketToken(who.user));

async function chat() {
  const seller = await createUser();
  const buyer = await createUser();
  const listing = await createListing(seller);
  const { id } = (await api.post(`/api/listings/${listing.id}/conversations`).set('Cookie', buyer.cookie).expect(201)).body;
  await api.post(`/api/listings/${listing.id}/conversations`).set('Cookie', buyer.cookie).expect(200);
  return { seller, buyer, listing, id };
}
const text = (conversationId, value = 'Is it available?') => ({ conversationId, text: value, clientId: randomUUID() });

describe('connecting', () => {
  it('refuses other websites, session tokens and banned users', async () => {
    const { user } = await createUser();
    await expect(open(signSocketToken(user), 'https://evil.test')).rejects.toThrow();
    await expect(open(signSession(user))).rejects.toThrow('unauthorized');
    const banned = await createUser({ banned: true });
    await expect(login(banned)).rejects.toThrow('unauthorized');
  });
});

describe('chat', () => {
  it('delivers a message to the other person and saves it', async () => {
    const { seller, buyer, id } = await chat();
    const [a, b] = [await login(buyer), await login(seller)];
    expect(await b.emitWithAck('conversation:join', id)).toEqual({ ok: true });
    const received = once(b, 'message:new');
    const listUpdate = once(b, 'conversation:updated');
    const reply = await a.emitWithAck('message:send', text(id));
    expect(reply.ok).toBe(true);
    expect((await received).text).toBe('Is it available?');
    expect((await listUpdate).lastMessage.text).toBe('Is it available?');
    const saved = await api.get(`/api/conversations/${id}/messages`).set('Cookie', seller.cookie);
    expect(saved.body).toEqual([reply.message]);
  });
  it('saves a repeated message once', async () => {
    const { buyer, id } = await chat();
    const socket = await login(buyer);
    const message = text(id);
    const first = await socket.emitWithAck('message:send', message);
    expect(await socket.emitWithAck('message:send', message)).toEqual(first);
    expect(await Message.countDocuments()).toBe(1);
  });
  it('keeps strangers and visitors out', async () => {
    const { id } = await chat();
    const stranger = await createUser();
    for (const socket of [await login(stranger), await open()]) {
      expect((await socket.emitWithAck('conversation:join', id)).ok).toBe(false);
      expect((await socket.emitWithAck('message:send', text(id))).ok).toBe(false);
    }
    await api.get(`/api/conversations/${id}/messages`).set('Cookie', stranger.cookie).expect(404);
    expect(await Message.countDocuments()).toBe(0);
  });
  it('returns messages missed while offline', async () => {
    const { seller, buyer, id } = await chat();
    const socket = await login(buyer);
    const sent = [];
    for (const word of ['one', 'two', 'three']) sent.push((await socket.emitWithAck('message:send', text(id, word))).message);
    const get = async (query) => (await api.get(`/api/conversations/${id}/messages`).query(query).set('Cookie', seller.cookie)).body.map((m) => m.text);
    expect(await get({ after: sent[0].id })).toEqual(['two', 'three']);
    expect(await get({ before: sent[2].id })).toEqual(['one', 'two']);
  });
  it('refuses invalid and too many messages', async () => {
    const { buyer, id } = await chat();
    const socket = await login(buyer);
    expect(await socket.emitWithAck('message:send', { conversationId: { $ne: null }, text: 'x' })).toEqual({ ok: false, error: 'Invalid message' });
    let last;
    for (let i = 0; i < 10; i += 1) last = await socket.emitWithAck('message:send', text(id, `m${i}`));
    expect(last.error).toMatch(/too fast/);
  });
});

describe('live status', () => {
  it('tells visitors when an item is removed, and disconnects a banned user', async () => {
    const admin = await createUser({ role: 'admin' });
    const student = await createUser();
    const listing = await createListing(student);
    const visitor = await open();
    visitor.emit('listing:watch', listing.id);
    await new Promise((r) => { setTimeout(r, 100); });
    const change = once(visitor, 'listing:status');
    await api.patch(`/api/admin/listings/${listing.id}/remove`).set('Cookie', admin.cookie).expect(200);
    expect(await change).toEqual({ listingId: listing.id, status: 'removed' });
    const socket = await login(student);
    const closed = once(socket, 'disconnect');
    await api.patch(`/api/admin/users/${student.id}/ban`).set('Cookie', admin.cookie).send({ banned: true });
    await closed;
  });
});
