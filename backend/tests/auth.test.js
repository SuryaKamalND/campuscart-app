import { describe, expect, it, vi } from 'vitest';
import { getGoogleProfile } from '../src/auth/google.js';
import { signSocketToken } from '../src/auth/tokens.js';
import { User } from '../src/models/User.js';
import { api, createUser, useDatabase } from './helpers.js';

vi.mock('../src/auth/google.js', () => ({
  startGoogleLogin: async () => ({ url: 'https://accounts.google.com/fake', state: 'abc123', codeVerifier: 'verifier.with.dots' }),
  getGoogleProfile: vi.fn(),
}));
useDatabase();

const ACCOUNT = { name: 'Asha', email: 'Asha@Test.dev', password: 'correct horse' };
const cookieOf = (res, name = 'session') => res.headers['set-cookie'].find((c) => c.startsWith(`${name}=`));
const me = (cookie) => api.get('/api/auth/me').set('Cookie', cookie);

describe('passwords', () => {
  it('stores a salted hash, never the password', async () => {
    await api.post('/api/auth/register').send(ACCOUNT).expect(201);
    await api.post('/api/auth/register').send({ ...ACCOUNT, email: 'b@test.dev' }).expect(201);
    const [a, b] = await User.find().select('+passwordHash');
    expect(a.passwordHash).toMatch(/^\$2b\$12\$/);
    expect(a.passwordHash).not.toBe(b.passwordHash); // same password, different salt
  });
  it('logs in, and gives the same answer for a wrong password and an unknown email', async () => {
    await api.post('/api/auth/register').send(ACCOUNT);
    await api.post('/api/auth/login').send(ACCOUNT).expect(200);
    const wrong = await api.post('/api/auth/login').send({ ...ACCOUNT, password: 'wrong' });
    const unknown = await api.post('/api/auth/login').send({ ...ACCOUNT, email: 'nobody@test.dev' });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);
  });
  it('refuses duplicates, short passwords and passwords over 72 bytes', async () => {
    await api.post('/api/auth/register').send(ACCOUNT);
    await api.post('/api/auth/register').send(ACCOUNT).expect(409);
    await api.post('/api/auth/register').send({ ...ACCOUNT, email: 'c@test.dev', password: 'short' }).expect(400);
    await api.post('/api/auth/register').send({ ...ACCOUNT, email: 'c@test.dev', password: 'é'.repeat(40) }).expect(400);
  });
  it('blocks the 11th wrong password', async () => {
    const attempt = () => api.post('/api/auth/login').send({ email: 'limit@test.dev', password: 'wrong' });
    for (let i = 0; i < 10; i += 1) expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(429);
  });
});

describe('injection', () => {
  it('refuses a NoSQL injection at login', async () => {
    await api.post('/api/auth/register').send(ACCOUNT);
    await api.post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } }).expect(400);
  });
  it('ignores a role sent at sign-up', async () => {
    const res = await api.post('/api/auth/register').send({ ...ACCOUNT, role: 'admin' });
    expect(res.body.role).toBe('user');
  });
});

describe('JWT', () => {
  it('uses a cookie that page scripts cannot read', async () => {
    const cookie = cookieOf(await api.post('/api/auth/register').send(ACCOUNT));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    await me(cookie).expect(200);
  });
  it('refuses a changed token', async () => {
    const { cookie } = await createUser();
    const [head, payload, signature] = cookie.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url')), sub: 'x' })).toString('base64url');
    await me(`${head}.${forged}.${signature}`).expect(401);
    await me('session=nonsense').expect(401);
    await api.get('/api/auth/me').expect(401);
  });
  it('refuses a socket token as a session', async () => {
    const { user } = await createUser();
    await me(`session=${signSocketToken(user)}`).expect(401);
  });
});

describe('roles', () => {
  it('lets only admins into admin routes', async () => {
    const student = await createUser();
    const admin = await createUser({ role: 'admin' });
    await api.get('/api/admin/stats').expect(401);
    await api.get('/api/admin/stats').set('Cookie', student.cookie).expect(403);
    await api.get('/api/admin/stats').set('Cookie', admin.cookie).expect(200);
  });
  it('bans at once, but never an admin', async () => {
    const student = await createUser();
    const admin = await createUser({ role: 'admin' });
    const ban = (id, banned = true) => api.patch(`/api/admin/users/${id}/ban`).set('Cookie', admin.cookie).send({ banned });
    await ban(student.id).expect(200);
    await me(student.cookie).expect(403);
    await ban(student.id, false).expect(200);
    await me(student.cookie).expect(401); // unbanned, but the old token stays invalid
    await ban(admin.id).expect(403);
  });
  it('treats search text as text, not as a pattern', async () => {
    const admin = await createUser({ role: 'admin' });
    const find = async (q) => (await api.get('/api/admin/users').query({ q }).set('Cookie', admin.cookie)).body.length;
    expect(await find('user')).toBe(1);
    expect(await find('.*')).toBe(0);
  });
});

describe('Google login', () => {
  const PROFILE = { sub: 'google-1', email: 'asha@test.dev', name: 'Asha G' };
  const callback = (query, cookie = 'oauth=abc123.verifier.with.dots') => api.get('/api/auth/google/callback').query(query).set('Cookie', cookie);

  it('sends the browser to Google and remembers state and verifier', async () => {
    const res = await api.get('/api/auth/google').expect(302);
    expect(res.headers.location).toMatch(/^https:\/\/accounts\.google\.com/);
    expect(cookieOf(res, 'oauth')).toMatch(/^oauth=abc123\.verifier\.with\.dots;.*HttpOnly/);
  });
  it('creates an account once and logs in', async () => {
    getGoogleProfile.mockResolvedValue(PROFILE);
    const res = await callback({ code: 'c', state: 'abc123' });
    expect(getGoogleProfile).toHaveBeenCalledWith({ code: 'c', codeVerifier: 'verifier.with.dots' });
    await me(cookieOf(res)).expect(200);
    await callback({ code: 'c', state: 'abc123' });
    expect(await User.countDocuments()).toBe(1);
  });
  it('refuses a wrong or missing state', async () => {
    getGoogleProfile.mockClear();
    expect((await callback({ code: 'c', state: 'evil' })).headers.location).toMatch(/error=google_failed/);
    expect((await callback({ code: 'c', state: 'abc123' }, 'x=1')).headers.location).toMatch(/error=google_failed/);
    expect(getGoogleProfile).not.toHaveBeenCalled();
  });
  it('gives the verified owner the account and ends old access', async () => {
    const old = cookieOf(await api.post('/api/auth/register').send(ACCOUNT)); // maybe a stranger
    getGoogleProfile.mockResolvedValue(PROFILE);
    await me(cookieOf(await callback({ code: 'c', state: 'abc123' }))).expect(200);
    await me(old).expect(401);
    await api.post('/api/auth/login').send(ACCOUNT).expect(401);
    expect(await User.countDocuments()).toBe(1);
  });
});
