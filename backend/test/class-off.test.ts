import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, makeClientWithCredits, makeSession, makeUser, prisma, resetDb } from './helpers.js';
import { studioDate } from '../src/lib/time.js';

describe('a class with no instructor is off', () => {
  beforeEach(resetDb);
  afterAll(() => prisma.$disconnect());

  it('is hidden from clients and the website, and nobody can book it, the desk included', async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');
    const client = await makeClientWithCredits(5);
    const off = await makeSession({ inHours: 48, noInstructor: true });
    const on = await makeSession({ inHours: 50 });
    const day = studioDate(off.startsAt);
    const to = studioDate(on.startsAt);

    const listed = (await app.inject({ method: 'GET', url: `/sessions?from=${day}&to=${to}`, headers: client.auth })).json();
    expect(listed.map((s: { id: string }) => s.id)).toEqual([on.id]);
    const site = (await app.inject({ method: 'GET', url: `/public/sessions?from=${day}&to=${to}` })).json();
    expect(site.sessions.map((s: { id: string }) => s.id)).toEqual([on.id]);
    expect((await app.inject({ method: 'GET', url: `/public/sessions/${off.id}` })).statusCode).toBe(404);

    const book = await app.inject({ method: 'POST', url: `/sessions/${off.id}/book`, headers: client.auth, payload: {} });
    expect(book.statusCode).toBe(409);
    expect(book.json().error.code).toBe('CLASS_OFF');
    expect((await app.inject({ method: 'POST', url: `/sessions/${on.id}/book`, headers: client.auth, payload: {} })).statusCode).toBe(200);
    const desk = await app.inject({ method: 'POST', url: `/admin/sessions/${off.id}/bookings`, headers: admin.auth, payload: { userId: client.id } });
    expect(desk.json().error.code).toBe('CLASS_OFF');
    expect(await prisma.classBooking.count({ where: { sessionId: off.id } })).toBe(0);
  });
});
