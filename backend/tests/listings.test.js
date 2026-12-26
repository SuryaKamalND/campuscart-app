import { describe, expect, it } from 'vitest';
import { Listing } from '../src/models/Listing.js';
import { cleanText } from '../src/utils/cleanText.js';
import { PNG, api, createListing, createUser, useDatabase } from './helpers.js';

useDatabase();

const upload = (user, bytes = PNG, name = 'a.png') => api.post('/api/images').set('Cookie', user.cookie).attach('image', bytes, name);
const BODY = { title: 'Physics book', description: 'Clean copy, no marks <script>', category: 'books', condition: 'good', pricePaise: 25_000 };

describe('photos', () => {
  it('stores a photo and serves it with safe headers', async () => {
    const { id } = (await upload(await createUser()).expect(201)).body;
    const res = await api.get(`/api/images/${id}`).expect(200);
    expect(res.headers).toMatchObject({ 'content-type': 'image/png', 'x-content-type-options': 'nosniff' });
    expect(Buffer.compare(res.body, PNG)).toBe(0);
  });
  it('refuses fake types, large files, missing files and visitors', async () => {
    const user = await createUser();
    await upload(user, Buffer.from('MZ this is a program'), 'photo.jpg').expect(415);
    await upload(user, Buffer.from('<svg onload="alert(1)"/>'), 'photo.svg').expect(415);
    await upload(user, Buffer.concat([PNG, Buffer.alloc(1024 * 1024)])).expect(413);
    await api.post('/api/images').set('Cookie', user.cookie).expect(400);
    await api.post('/api/images').attach('image', PNG, 'a.png').expect(401);
  });
});

describe('listings', () => {
  it('creates a listing and returns the text unchanged for React to escape', async () => {
    const user = await createUser();
    const { id } = (await upload(user)).body;
    const res = await api.post('/api/listings').set('Cookie', user.cookie).send({ ...BODY, imageIds: [id], status: 'sold', seller: 'x' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ title: 'Physics book', description: BODY.description, status: 'available', seller: { id: user.id } });
  });
  it("refuses another user's photo and names wrong fields", async () => {
    const { id } = (await upload(await createUser())).body;
    const thief = await createUser();
    await api.post('/api/listings').set('Cookie', thief.cookie).send({ ...BODY, imageIds: [id] }).expect(400);
    const res = await api.post('/api/listings').set('Cookie', thief.cookie).send({ ...BODY, title: ' a ', imageIds: [] });
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['imageIds', 'title']);
  });
  it('lets only the owner change or remove it', async () => {
    const owner = await createUser();
    const other = await createUser();
    const listing = await createListing(owner);
    const patch = (user, body) => api.patch(`/api/listings/${listing.id}`).set('Cookie', user.cookie).send(body);
    await patch(other, { pricePaise: 100 }).expect(403);
    expect((await patch(owner, { pricePaise: 40_000 })).body.pricePaise).toBe(40_000);
    await patch(owner, {}).expect(400);
    await api.delete(`/api/listings/${listing.id}`).set('Cookie', other.cookie).expect(403);
    await api.delete(`/api/listings/${listing.id}`).set('Cookie', owner.cookie).expect(204);
    await api.get(`/api/listings/${listing.id}`).expect(404);
  });
  it('filters, searches and pages', async () => {
    const seller = await createUser();
    await createListing(seller, { title: 'Hero cycle', category: 'cycles', pricePaise: 300_000 });
    for (let i = 0; i < 25; i += 1) await createListing(seller, { title: `Book ${i}`, category: 'books', pricePaise: 10_000 + i });
    await createListing(seller, { title: 'Sold book', category: 'books', status: 'sold' });
    const get = async (query) => (await api.get('/api/listings').query(query).expect(200)).body;
    expect(await get({ category: 'books' })).toMatchObject({ hasNext: true });
    expect((await get({ category: 'books', page: 2 })).items.map((i) => i.title)).toEqual(['Book 0']);
    expect((await get({ q: 'cycle' })).items).toHaveLength(1);
    expect((await get({ minPaise: 10_001, maxPaise: 10_003 })).items).toHaveLength(3);
    await api.get('/api/listings?category[$ne]=books').expect(200); // Express reads this as an unknown field: ignored
    await api.get('/api/listings?category=weapons').expect(400);
  });
  it('shows an item again when its reservation has expired', async () => {
    const seller = await createUser();
    const listing = await createListing(seller, { status: 'reserved', reservation: { until: new Date(Date.now() - 1000) } });
    expect((await api.get(`/api/listings/${listing.id}`)).body.status).toBe('available');
    expect((await api.get('/api/listings')).body.items).toHaveLength(1);
    expect((await Listing.findById(listing.id)).reservation).toBeUndefined();
  });
});

describe('cleanText', () => {
  it('removes control characters and keeps line breaks and <', () => {
    expect(cleanText('  a\u0000b\r\nprice < 500\u0007 ')).toBe('ab\nprice < 500');
  });
});
