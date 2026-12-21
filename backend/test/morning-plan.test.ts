import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { getApp, makeClientWithCredits, makeSession, makeUser, prisma, resetDb } from './helpers.js';
import { TZ } from '../src/lib/time.js';

/** A class two days from now at this studio time. */
async function classAt(hm: string) {
  const s = await makeSession({ inHours: 48 });
  const [h, m] = hm.split(':').map(Number);
  const startsAt = DateTime.now().setZone(TZ).plus({ days: 2 }).set({ hour: h, minute: m, second: 0, millisecond: 0 });
  return prisma.classSession.update({ where: { id: s.id }, data: { startsAt: startsAt.toJSDate(), endsAt: startsAt.plus({ minutes: 50 }).toJSDate() } });
}

describe('morning plans', () => {
  beforeEach(resetDb);
  afterAll(() => prisma.$disconnect());

  it('a client on a morning plan books 07:00–15:00 only; the desk can still book her later', async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');
    const client = await makeClientWithCredits(5);
    const [seven, three, four, evening] = await Promise.all(['07:00', '15:00', '16:00', '18:00'].map(classAt));

    // The desk ticks the plan on her.
    const set = await app.inject({ method: 'PATCH', url: `/admin/clients/${client.id}`, headers: admin.auth, payload: { morningOnly: true } });
    expect(set.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/admin/clients/${client.id}`, headers: admin.auth })).json().morningOnly).toBe(true);
    expect((await app.inject({ method: 'GET', url: '/me', headers: client.auth })).json().morningPlan).toEqual({ from: '07:00', until: '15:00' });

    for (const s of [seven, three]) {
      expect((await app.inject({ method: 'POST', url: `/sessions/${s.id}/book`, headers: client.auth, payload: {} })).statusCode).toBe(200);
    }
    for (const s of [four, evening]) {
      const r = await app.inject({ method: 'POST', url: `/sessions/${s.id}/book`, headers: client.auth, payload: {} });
      expect(r.statusCode).toBe(409);
      expect(r.json().error.code).toBe('MORNING_ONLY');
      // Paying for a single class does not get round it either.
      const single = await app.inject({ method: 'POST', url: `/sessions/${s.id}/book-single`, headers: client.auth, payload: {} });
      expect(single.statusCode).not.toBe(200);
    }

    // The desk is not held to it.
    const desk = await app.inject({ method: 'POST', url: `/admin/sessions/${evening.id}/bookings`, headers: admin.auth, payload: { userId: client.id } });
    expect(desk.statusCode).toBe(200);

    // Untick: she books any time again.
    await app.inject({ method: 'PATCH', url: `/admin/clients/${client.id}`, headers: admin.auth, payload: { morningOnly: false } });
    expect((await app.inject({ method: 'GET', url: '/me', headers: client.auth })).json().morningPlan).toBeNull();
    expect((await app.inject({ method: 'POST', url: `/sessions/${four.id}/book`, headers: client.auth, payload: {} })).statusCode).toBe(200);
  });

  it('the morning hours can be changed in the settings', async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');
    const client = await makeClientWithCredits(5);
    await prisma.userProfile.update({ where: { userId: client.id }, data: { morningOnly: true } });
    const four = await classAt('16:00');
    expect((await app.inject({ method: 'PATCH', url: '/admin/settings', headers: admin.auth, payload: { morningUntil: '16:00' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: `/sessions/${four.id}/book`, headers: client.auth, payload: {} })).statusCode).toBe(200);
  });
});
