import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../src/env.js';
import { getApp, makeUser, prisma, resetDb } from './helpers.js';

// Smallest valid files of each kind the planner takes.
const JPG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

describe('instagram planner', () => {
  beforeEach(resetDb);
  afterAll(() => prisma.$disconnect());

  async function setup() {
    const app = await getApp();
    const me = await makeUser('ADMIN', { isOwner: true });
    const otherOwner = await makeUser('ADMIN', { isOwner: true });
    env.PLANNER_USER_IDS = me.id;
    const upload = async (buf: Buffer, name = 'a.jpg') => {
      const r = await app.inject({ method: 'POST', url: `/planner/media?filename=${name}&width=1080&height=1350`, headers: { ...me.auth, 'content-type': 'application/octet-stream' }, payload: buf });
      expect(r.statusCode).toBe(200);
      return r.json().id as string;
    };
    return { app, me, otherOwner, upload };
  }

  it('opens for the listed account only, on every route', async () => {
    const { app, otherOwner } = await setup();
    const client = await makeUser('CLIENT');
    expect((await app.inject({ method: 'GET', url: '/planner/posts' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/planner/posts', headers: client.auth })).statusCode).toBe(403);
    // Another owner of the studio is still not let in.
    for (const [method, url] of [['GET', '/planner/session'], ['GET', '/planner/posts'], ['GET', '/planner/media'], ['POST', '/planner/instagram/import']] as const) {
      expect((await app.inject({ method, url, headers: otherOwner.auth, payload: method === 'POST' ? {} : undefined })).statusCode).toBe(403);
    }
    // No list set: closed to everyone.
    env.PLANNER_USER_IDS = '';
    const me2 = await makeUser('ADMIN', { isOwner: true });
    expect((await app.inject({ method: 'GET', url: '/planner/session', headers: me2.auth })).statusCode).toBe(403);
  });

  it('uploads, plans, orders, publishes and keeps the originals untouched', async () => {
    const { app, me, upload } = await setup();
    expect((await app.inject({ method: 'GET', url: '/planner/session', headers: me.auth })).json()).toMatchObject({ ok: true, instagram: { connected: false } });

    // Only real images get in.
    const bad = await app.inject({ method: 'POST', url: '/planner/media?width=1&height=1', headers: { ...me.auth, 'content-type': 'application/octet-stream' }, payload: Buffer.from('hello, not an image') });
    expect(bad.statusCode).toBe(400);

    // A large photo (6 MB) goes through; the size is read from the file.
    const big = Buffer.concat([PNG.subarray(0, 33), Buffer.alloc(6 * 1024 * 1024), PNG.subarray(33)]);
    const bigUp = await app.inject({ method: 'POST', url: '/planner/media?filename=big.png', headers: { ...me.auth, 'content-type': 'application/octet-stream' }, payload: big });
    expect(bigUp.statusCode).toBe(200);
    expect(bigUp.json()).toMatchObject({ width: 1, height: 1, mime: 'image/png' });
    await app.inject({ method: 'DELETE', url: `/planner/media/${bigUp.json().id}`, headers: me.auth });

    const a = await upload(JPG, 'a.jpg');
    const b = await upload(PNG, 'b.png');
    const c = await upload(JPG, 'c.jpg');
    expect((await app.inject({ method: 'PUT', url: `/planner/media/${a}/preview`, headers: { ...me.auth, 'content-type': 'application/octet-stream' }, payload: PNG })).statusCode).toBe(200);
    const orig = await app.inject({ method: 'GET', url: `/planner/media/${a}/original`, headers: me.auth });
    expect(orig.headers['content-type']).toBe('image/jpeg');
    expect(Buffer.compare(orig.rawPayload, JPG)).toBe(0);
    expect((await app.inject({ method: 'GET', url: `/planner/media/${a}/preview`, headers: me.auth })).headers['content-type']).toBe('image/png');

    // One post each, and a carousel of two.
    const single = (await app.inject({ method: 'POST', url: '/planner/posts', headers: me.auth, payload: { mediaIds: [a] } })).json().posts[0];
    const caro = (await app.inject({ method: 'POST', url: '/planner/posts', headers: me.auth, payload: { mediaIds: [b, c], carousel: true } })).json().posts[0];
    expect(caro).toMatchObject({ type: 'CAROUSEL', status: 'DRAFT', coverMediaId: b });
    let list = (await app.inject({ method: 'GET', url: '/planner/posts', headers: me.auth })).json();
    expect(list.planned.map((p: { id: string }) => p.id)).toEqual([caro.id, single.id]);

    await app.inject({ method: 'POST', url: '/planner/posts/reorder', headers: me.auth, payload: { ids: [single.id, caro.id] } });
    const patched = (await app.inject({ method: 'PATCH', url: `/planner/posts/${caro.id}`, headers: me.auth, payload: { caption: 'Reformer ✦', category: 'PILATES', status: 'SCHEDULED', plannedAt: '2027-01-05T09:00:00+01:00', crop: { x: 30, y: 60, zoom: 1.4 }, coverMediaId: c, notes: 'Story too' } })).json();
    expect(patched).toMatchObject({ caption: 'Reformer ✦', category: 'PILATES', status: 'SCHEDULED', crop: { x: 30, y: 60, zoom: 1.4 }, coverMediaId: c });
    list = (await app.inject({ method: 'GET', url: '/planner/posts', headers: me.auth })).json();
    expect(list.planned.map((p: { id: string }) => p.id)).toEqual([single.id, caro.id]);

    // The image in use cannot be deleted; the post can, and the image stays in the library.
    expect((await app.inject({ method: 'DELETE', url: `/planner/media/${a}`, headers: me.auth })).statusCode).toBe(409);
    const dup = (await app.inject({ method: 'POST', url: `/planner/posts/${single.id}/duplicate`, headers: me.auth })).json();
    expect(dup).toMatchObject({ status: 'DRAFT', items: [{ mediaId: a }] });

    // Replace the image of a post.
    expect((await app.inject({ method: 'PUT', url: `/planner/posts/${dup.id}/items`, headers: me.auth, payload: { mediaIds: [c] } })).json().items).toEqual([expect.objectContaining({ mediaId: c })]);

    // Published by hand: it leaves the plan and joins the feed below.
    await app.inject({ method: 'PATCH', url: `/planner/posts/${single.id}`, headers: me.auth, payload: { status: 'PUBLISHED' } });
    list = (await app.inject({ method: 'GET', url: '/planner/posts', headers: me.auth })).json();
    expect(list.published.map((p: { id: string }) => p.id)).toEqual([single.id]);
    expect(list.published[0].publishedAt).toBeTruthy();
    expect(list.planned.map((p: { id: string }) => p.id)).not.toContain(single.id);

    await app.inject({ method: 'DELETE', url: `/planner/posts/${single.id}`, headers: me.auth });
    await app.inject({ method: 'DELETE', url: `/planner/posts/${dup.id}`, headers: me.auth });
    expect((await app.inject({ method: 'DELETE', url: `/planner/media/${a}`, headers: me.auth })).statusCode).toBe(200);
    const lib = (await app.inject({ method: 'GET', url: '/planner/media', headers: me.auth })).json();
    expect(lib.map((m: { id: string }) => m.id).sort()).toEqual([b, c].sort());
    expect(lib.find((m: { id: string }) => m.id === c).usedIn).toBe(1);

    // Published posts: newest first, and their order can be changed by hand without touching dates.
    const pub = (await app.inject({ method: 'POST', url: '/planner/posts', headers: me.auth, payload: { mediaIds: [b, c], status: 'PUBLISHED', publishedAt: '2026-11-01T12:00:00Z' } })).json().posts;
    const older = (await app.inject({ method: 'POST', url: '/planner/posts', headers: me.auth, payload: { mediaIds: [c], status: 'PUBLISHED', publishedAt: '2026-06-01T12:00:00Z' } })).json().posts[0];
    const order = async () => (await app.inject({ method: 'GET', url: '/planner/posts', headers: me.auth })).json().published.map((p: { id: string }) => p.id);
    expect(await order()).toEqual([pub[0].id, pub[1].id, older.id]);
    await app.inject({ method: 'POST', url: '/planner/posts/reorder', headers: me.auth, payload: { list: 'published', ids: [older.id, pub[1].id, pub[0].id] } });
    expect(await order()).toEqual([older.id, pub[1].id, pub[0].id]);
    const after = (await app.inject({ method: 'GET', url: '/planner/posts', headers: me.auth })).json().published.find((p: { id: string }) => p.id === older.id);
    expect(after.publishedAt).toBe('2026-06-01T12:00:00.000Z');
    // Planned reorders never move published posts.
    await app.inject({ method: 'POST', url: '/planner/posts/reorder', headers: me.auth, payload: { ids: [pub[0].id] } });
    expect(await order()).toEqual([older.id, pub[1].id, pub[0].id]);
    // A newly published post still lands on top by its date.
    const fresh = (await app.inject({ method: 'POST', url: '/planner/posts', headers: me.auth, payload: { mediaIds: [b], status: 'PUBLISHED' } })).json().posts[0];
    expect((await order())[0]).toBe(fresh.id);

    // Instagram is not connected: the import says so, and nothing is pretended.
    const imp = await app.inject({ method: 'POST', url: '/planner/instagram/import', headers: me.auth, payload: {} });
    expect(imp.statusCode).toBe(409);
    expect(imp.json().error.code).toBe('INSTAGRAM_NOT_CONNECTED');
  });
});
