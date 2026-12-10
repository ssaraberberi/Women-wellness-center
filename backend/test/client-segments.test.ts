import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, makeClientWithCredits, makeSession, makeUser, prisma, resetDb } from './helpers.js';

describe('admin client list filters', () => {
  beforeEach(resetDb);
  afterAll(() => prisma.$disconnect());

  it('sorts clients into active, plan, expired plan, single class only, nothing bought, disabled', async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');

    const withPlan = await makeClientWithCredits(8); // a live package
    const expired = await makeClientWithCredits(4);
    await prisma.creditWallet.updateMany({ where: { userId: expired.id }, data: { expiresAt: new Date(Date.now() - 86_400_000) } });
    await prisma.membershipPurchase.updateMany({ where: { userId: expired.id }, data: { status: 'EXPIRED' } });

    const single = await makeUser('CLIENT');
    const one = await prisma.membershipProduct.create({ data: { kind: 'SINGLE', name: '1 klasë', price: 2400, classCredits: 1, validityDays: 30 } });
    await prisma.membershipPurchase.create({ data: { userId: single.id, productId: one.id, status: 'ACTIVE', nameSnapshot: one.name, priceSnapshot: one.price, classCredits: 1, validityDays: 30 } });

    const nothing = await makeUser('CLIENT');
    const disabled = await makeUser('CLIENT');
    await prisma.user.update({ where: { id: disabled.id }, data: { status: 'DISABLED' } });

    // Active: booked a class (here, one coming up).
    const s = await makeSession({ inHours: 24 });
    await prisma.classBooking.create({ data: { sessionId: s.id, userId: single.id } });

    const ids = async (segment: string) =>
      ((await app.inject({ method: 'GET', url: `/admin/clients?segment=${segment}&limit=500`, headers: admin.auth })).json() as { id: string }[]).map((c) => c.id).sort();

    expect(await ids('plan')).toEqual([withPlan.id]);
    expect(await ids('planExpired')).toEqual([expired.id]);
    expect(await ids('single')).toEqual([single.id]);
    expect(await ids('active')).toEqual([single.id]);
    expect(await ids('none')).toEqual([nothing.id]);
    expect(await ids('disabled')).toEqual([disabled.id]);

    const counts = (await app.inject({ method: 'GET', url: '/admin/clients/segments', headers: admin.auth })).json();
    expect(counts).toEqual({ all: 5, active: 1, plan: 1, planExpired: 1, single: 1, none: 1, disabled: 1 });

    expect((await app.inject({ method: 'GET', url: '/admin/clients/segments', headers: withPlan.auth })).statusCode).toBe(403);
  });
});
