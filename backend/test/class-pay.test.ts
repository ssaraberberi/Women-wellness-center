import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { accrueClassPay } from '../src/services/class-pay.js';
import { getApp, makeSession, makeUser, prisma, resetDb } from './helpers.js';

describe('class pay: an instructor earns the class pay once a booked class is over', () => {
  beforeEach(resetDb);
  afterAll(() => prisma.$disconnect());

  it('pays booked classes that are over, once each; not empty, cancelled or future ones', async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');
    const coach = await makeUser('STAFF', { instructor: true });
    const client = await makeUser('CLIENT');

    const done = await makeSession({ inHours: -3, instructorId: coach.id });
    await prisma.classBooking.create({ data: { sessionId: done.id, userId: client.id } });
    const empty = await makeSession({ inHours: -5, instructorId: coach.id });
    const cancelled = await makeSession({ inHours: -6, instructorId: coach.id });
    await prisma.classBooking.create({ data: { sessionId: cancelled.id, userId: client.id } });
    await prisma.classSession.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED' } });
    const later = await makeSession({ inHours: 4, instructorId: coach.id });
    await prisma.classBooking.create({ data: { sessionId: later.id, userId: client.id } });

    expect(await accrueClassPay()).toBe(1);
    expect(await accrueClassPay()).toBe(0); // once per class
    const p = await prisma.staffPayout.findFirstOrThrow({ where: { sessionId: done.id } });
    expect(p).toMatchObject({ staffId: coach.id, amount: 1500, createdById: null });
    expect(await prisma.staffPayout.count({ where: { sessionId: { in: [empty.id, cancelled.id, later.id] } } })).toBe(0);

    // In the month's list, marked as added by the app, with its class.
    const month = DateTime.fromJSDate(done.startsAt).setZone('Europe/Tirane').toFormat('yyyy-MM');
    const list = (await app.inject({ method: 'GET', url: `/admin/finance/payouts?month=${month}`, headers: admin.auth })).json();
    expect(list.lines[0]).toMatchObject({ auto: true, amount: 1500, staffId: coach.id });
    // It cannot be deleted (it would come back), but its amount can change.
    expect((await app.inject({ method: 'DELETE', url: `/admin/payouts/${p.id}`, headers: admin.auth })).statusCode).toBe(409);
    expect((await app.inject({ method: 'PUT', url: `/admin/payouts/${p.id}`, headers: admin.auth, payload: { staffId: coach.id, amount: 0, paidOn: list.lines[0].paidOn, method: 'CASH' } })).statusCode).toBe(200);
    expect(await accrueClassPay()).toBe(0);

    // The rate is a studio setting; 0 switches it off.
    await prisma.studioSettings.update({ where: { id: 1 }, data: { classPay: 0 } });
    await prisma.classSession.update({ where: { id: later.id }, data: { startsAt: new Date(Date.now() - 2 * 3600_000), endsAt: new Date(Date.now() - 3600_000) } });
    expect(await accrueClassPay()).toBe(0);
    await prisma.studioSettings.update({ where: { id: 1 }, data: { classPay: 2000 } });
    expect(await accrueClassPay()).toBe(1);
    expect((await prisma.staffPayout.findFirstOrThrow({ where: { sessionId: later.id } })).amount).toBe(2000);
  });
});

describe('class pay migration: hand-entered class pay is linked to its class', () => {
  beforeEach(resetDb);

  it('links 1,500 L entered for the only booked class that day, and nothing ambiguous', async () => {
    const { readFileSync } = await import('node:fs');
    const sql = readFileSync(new URL('../prisma/migrations/20261214120000_class_pay/migration.sql', import.meta.url), 'utf8');
    const link = sql.slice(sql.indexOf('WITH booked AS'));
    const admin = await makeUser('ADMIN');
    const coach = await makeUser('STAFF', { instructor: true });
    const client = await makeUser('CLIENT');
    const day = (s: { startsAt: Date }) => new Date(`${DateTime.fromJSDate(s.startsAt).setZone('Europe/Tirane').toISODate()}T00:00:00Z`);

    // One booked class 3 days ago, paid by hand: linked.
    const one = await makeSession({ inHours: -72, instructorId: coach.id });
    await prisma.classBooking.create({ data: { sessionId: one.id, userId: client.id } });
    const paidOne = await prisma.staffPayout.create({ data: { staffId: coach.id, amount: 1500, paidOn: day(one), createdById: admin.id } });
    // Two booked classes 5 days ago, one payment: which class is unclear, so left alone.
    const a = await makeSession({ inHours: -120, instructorId: coach.id });
    const b = await makeSession({ inHours: -119, instructorId: coach.id });
    for (const s of [a, b]) await prisma.classBooking.create({ data: { sessionId: s.id, userId: client.id } });
    const paidAmbiguous = await prisma.staffPayout.create({ data: { staffId: coach.id, amount: 1500, paidOn: day(a), createdById: admin.id } });

    await prisma.$executeRawUnsafe(link);
    expect((await prisma.staffPayout.findUniqueOrThrow({ where: { id: paidOne.id } })).sessionId).toBe(one.id);
    expect((await prisma.staffPayout.findUniqueOrThrow({ where: { id: paidAmbiguous.id } })).sessionId).toBeNull();
  });
});
