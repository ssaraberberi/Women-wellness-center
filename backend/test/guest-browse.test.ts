import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, makeClientWithCredits, makeSession, prisma, resetDb } from './helpers.js';
import { studioDate } from '../src/lib/time.js';

/**
 * App Store 5.1.1(v): someone who has not signed in can look at the classes,
 * the timetable, the packages and the spa menu. Anything of an account — booking,
 * buying, her bookings — still needs one, and a guest sees nobody's data.
 */
describe('browsing without an account', () => {
  beforeEach(resetDb);
  afterAll(() => prisma.$disconnect());

  it('a guest reads the timetable, a class, the packages and the spa menu', async () => {
    const app = await getApp();
    const s = await makeSession({ inHours: 30 });
    const client = await makeClientWithCredits(3);
    await app.inject({ method: 'POST', url: `/sessions/${s.id}/book`, headers: client.auth, payload: {} });
    const day = studioDate(s.startsAt);

    const list = await app.inject({ method: 'GET', url: `/sessions?from=${day}` });
    expect(list.statusCode).toBe(200);
    const row = list.json().find((x: { id: string }) => x.id === s.id);
    expect(row.booked).toBe(1);
    expect(row.myBookingId).toBeNull();
    expect(JSON.stringify(list.json())).not.toContain(client.id);

    const one = await app.inject({ method: 'GET', url: `/sessions/${s.id}` });
    expect(one.statusCode).toBe(200);
    expect(one.json()).toMatchObject({ myBookingId: null, myCredits: 0, eligible: false, duo: null });

    const days = await app.inject({ method: 'GET', url: `/calendar/days?from=${day}&to=${day}` });
    expect(days.statusCode).toBe(200);
    expect(days.json()).toEqual([{ date: day, classes: 1, booked: 1, mine: 0 }]);

    for (const url of ['/products', '/spa/treatments', '/class-types', '/instructors', '/announcements']) {
      expect((await app.inject({ method: 'GET', url })).statusCode, url).toBe(200);
    }
  });

  it('a signed-in client still sees her own booking on the same endpoints', async () => {
    const app = await getApp();
    const s = await makeSession({ inHours: 30 });
    const client = await makeClientWithCredits(3);
    const b = await app.inject({ method: 'POST', url: `/sessions/${s.id}/book`, headers: client.auth, payload: {} });
    const one = await app.inject({ method: 'GET', url: `/sessions/${s.id}`, headers: client.auth });
    expect(one.json().myBookingId).toBe(b.json().id ?? one.json().myBookingId);
    expect(one.json().myBookingId).not.toBeNull();
    expect(one.json().myCredits).toBe(2);
  });

  it('a guest cannot book, buy or read anything of an account', async () => {
    const app = await getApp();
    const s = await makeSession({ inHours: 30 });
    const off = await makeSession({ inHours: 30, noInstructor: true });
    for (const [method, url] of [
      ['POST', `/sessions/${s.id}/book`],
      ['POST', `/sessions/${s.id}/book-single`],
      ['POST', `/sessions/${s.id}/waitlist`],
      ['POST', '/orders'],
      ['POST', '/spa/appointments'],
      ['GET', '/me'],
      ['GET', '/me/home'],
      ['GET', '/me/bookings'],
      ['GET', '/me/memberships'],
    ] as const) {
      const r = await app.inject({ method, url, payload: method === 'POST' ? {} : undefined });
      expect(r.statusCode, `${method} ${url}`).toBe(401);
    }
    // A class that is off is not shown to a guest.
    expect((await app.inject({ method: 'GET', url: `/sessions/${off.id}` })).statusCode).toBe(404);
    // A bad token is refused, not taken for a guest.
    expect((await app.inject({ method: 'GET', url: `/sessions/${s.id}`, headers: { authorization: 'Bearer nope' } })).statusCode).toBe(401);
  });
});
