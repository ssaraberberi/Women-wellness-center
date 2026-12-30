import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { getApp, makeUser, prisma, resetDb } from './helpers.js';

const month = DateTime.now().setZone('Europe/Tirane').toFormat('yyyy-MM');
const today = DateTime.now().setZone('Europe/Tirane').toISODate()!;

async function paidOrder(clientId: string, amount: number, method: 'CASH' | 'CARD_AT_STUDIO', adminId: string) {
  const order = await prisma.order.create({ data: { reference: `DUA-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, userId: clientId, status: 'PAID', subtotal: amount, total: amount } });
  return prisma.payment.create({ data: { orderId: order.id, method, status: 'COMPLETED', amount, confirmedById: adminId, completedAt: new Date() } });
}

describe('admin finance: takings, staff payouts, profit', () => {
  beforeEach(resetDb);
  afterAll(() => prisma.$disconnect());

  it("adds up a month and lists every line behind it", async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');
    const coach = await makeUser('STAFF', { instructor: true });
    const client = await makeUser('CLIENT');

    const p1 = await paidOrder(client.id, 14_500, 'CASH', admin.id);
    await paidOrder(client.id, 2_400, 'CARD_AT_STUDIO', admin.id);
    await prisma.refund.create({ data: { paymentId: p1.id, amount: 1_000, actorId: admin.id } });

    const add = await app.inject({ method: 'POST', url: '/admin/payouts', headers: admin.auth, payload: { staffId: coach.id, amount: 5_000, paidOn: today, method: 'CASH', note: 'Nëntor' } });
    expect(add.statusCode).toBe(200);
    // A payout to someone who is not on the team is refused.
    expect((await app.inject({ method: 'POST', url: '/admin/payouts', headers: admin.auth, payload: { staffId: client.id, amount: 100, paidOn: today } })).statusCode).toBe(404);

    const sum = (await app.inject({ method: 'GET', url: `/admin/finance/summary?month=${month}`, headers: admin.auth })).json();
    expect(sum.revenue).toMatchObject({ gross: 16_900, refunded: 1_000, net: 15_900, count: 2, byMethod: { CASH: 14_500, CARD_AT_STUDIO: 2_400 } });
    expect(sum.payouts.total).toBe(5_000);
    expect(sum.payouts.byStaff[0]).toMatchObject({ staffId: coach.id, total: 5_000, count: 1 });
    expect(sum.profit).toBe(10_900);

    const rev = (await app.inject({ method: 'GET', url: `/admin/finance/revenue?month=${month}`, headers: admin.auth })).json();
    expect(rev.lines).toHaveLength(3);
    expect(rev.lines.find((l: { kind: string }) => l.kind === 'REFUND')).toMatchObject({ amount: -1_000, clientId: client.id });
    expect(rev.lines.every((l: { client: string }) => !!l.client)).toBe(true);

    const pay = (await app.inject({ method: 'GET', url: `/admin/finance/payouts?month=${month}`, headers: admin.auth })).json();
    expect(pay.lines[0]).toMatchObject({ staffId: coach.id, amount: 5_000, paidOn: today, method: 'CASH', note: 'Nëntor' });

    // Correct it, then delete it: the profit follows.
    const id = add.json().id;
    expect((await app.inject({ method: 'PUT', url: `/admin/payouts/${id}`, headers: admin.auth, payload: { staffId: coach.id, amount: 6_000, paidOn: today, method: 'BANK' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/admin/finance/summary?month=${month}`, headers: admin.auth })).json().profit).toBe(9_900);
    expect((await app.inject({ method: 'DELETE', url: `/admin/payouts/${id}`, headers: admin.auth })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/admin/finance/summary?month=${month}`, headers: admin.auth })).json().profit).toBe(15_900);
    expect(await prisma.auditLog.count({ where: { entityType: 'staff_payout' } })).toBe(3);

    // A payout dated in another month stays there.
    const last = DateTime.now().setZone('Europe/Tirane').minus({ months: 1 });
    await app.inject({ method: 'POST', url: '/admin/payouts', headers: admin.auth, payload: { staffId: coach.id, amount: 700, paidOn: last.endOf('month').toISODate() } });
    expect((await app.inject({ method: 'GET', url: `/admin/finance/summary?month=${month}`, headers: admin.auth })).json().payouts.total).toBe(0);
    expect((await app.inject({ method: 'GET', url: `/admin/finance/summary?month=${last.toFormat('yyyy-MM')}`, headers: admin.auth })).json().payouts.total).toBe(700);
  });

  it('subtracts the studio costs (rent, electricity…) from the profit', async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');
    const client = await makeUser('CLIENT');
    await paidOrder(client.id, 50_000, 'CASH', admin.id);

    const rent = await app.inject({ method: 'POST', url: '/admin/expenses', headers: admin.auth, payload: { category: 'RENT', amount: 30_000, paidOn: today, method: 'BANK', note: 'Janar' } });
    expect(rent.statusCode).toBe(200);
    await app.inject({ method: 'POST', url: '/admin/expenses', headers: admin.auth, payload: { category: 'ELECTRICITY', amount: 4_000, paidOn: today } });
    // A zero or unknown cost is refused.
    expect((await app.inject({ method: 'POST', url: '/admin/expenses', headers: admin.auth, payload: { category: 'RENT', amount: 0, paidOn: today } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/admin/expenses', headers: admin.auth, payload: { category: 'CAR', amount: 10, paidOn: today } })).statusCode).toBe(400);

    let sum = (await app.inject({ method: 'GET', url: `/admin/finance/summary?month=${month}`, headers: admin.auth })).json();
    expect(sum.expenses).toMatchObject({ total: 34_000, count: 2 });
    expect(sum.expenses.byCategory[0]).toMatchObject({ category: 'RENT', total: 30_000 });
    expect(sum.profit).toBe(16_000);

    const list = (await app.inject({ method: 'GET', url: `/admin/finance/expenses?month=${month}`, headers: admin.auth })).json();
    expect(list.lines.find((l: { category: string }) => l.category === 'RENT')).toMatchObject({ amount: 30_000, paidOn: today, method: 'BANK', note: 'Janar' });

    const id = rent.json().id;
    expect((await app.inject({ method: 'PUT', url: `/admin/expenses/${id}`, headers: admin.auth, payload: { category: 'RENT', amount: 32_000, paidOn: today, method: 'BANK' } })).statusCode).toBe(200);
    sum = (await app.inject({ method: 'GET', url: `/admin/finance/summary?month=${month}`, headers: admin.auth })).json();
    expect(sum.profit).toBe(14_000);
    expect((await app.inject({ method: 'DELETE', url: `/admin/expenses/${id}`, headers: admin.auth })).statusCode).toBe(200);
    sum = (await app.inject({ method: 'GET', url: `/admin/finance/summary?month=${month}`, headers: admin.auth })).json();
    expect(sum.profit).toBe(46_000);
    expect(await prisma.auditLog.count({ where: { entityType: 'expense' } })).toBe(4);

    // In euros: converted at 85 lek, the euros and the rate kept beside it.
    const eur = await app.inject({ method: 'POST', url: '/admin/expenses', headers: admin.auth, payload: { category: 'RENT', currency: 'EUR', amountEur: 350.5, paidOn: today, method: 'BANK' } });
    expect(eur.statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/admin/expenses', headers: admin.auth, payload: { category: 'RENT', currency: 'EUR', paidOn: today } })).statusCode).toBe(400);
    const eurList = (await app.inject({ method: 'GET', url: `/admin/finance/expenses?month=${month}`, headers: admin.auth })).json();
    expect(eurList.eurRate).toBe(85);
    expect(eurList.lines.find((l: { id: string }) => l.id === eur.json().id)).toMatchObject({ currency: 'EUR', amountEur: 350.5, eurRate: 85, amount: 29_793 });
    sum = (await app.inject({ method: 'GET', url: `/admin/finance/summary?month=${month}`, headers: admin.auth })).json();
    expect(sum.profit).toBe(46_000 - 29_793);
    // Back to lek: the euro part goes.
    await app.inject({ method: 'PUT', url: `/admin/expenses/${eur.json().id}`, headers: admin.auth, payload: { category: 'RENT', amount: 30_000, paidOn: today } });
    expect(await prisma.expense.findUnique({ where: { id: eur.json().id } })).toMatchObject({ currency: 'ALL', amount: 30_000, amountEurCents: null, eurRate: null });
  });

  it('is for admins only', async () => {
    const app = await getApp();
    const coach = await makeUser('STAFF', { instructor: true });
    expect((await app.inject({ method: 'GET', url: `/admin/finance/summary?month=${month}`, headers: coach.auth })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/admin/payouts', headers: coach.auth, payload: { staffId: coach.id, amount: 1, paidOn: today } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/admin/expenses', headers: coach.auth, payload: { category: 'RENT', amount: 1, paidOn: today } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: `/admin/finance/expenses?month=${month}`, headers: coach.auth })).statusCode).toBe(403);
  });
});
