import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DateTime } from 'luxon';
import { route, zDate, zIdParams } from '../lib/http.js';
import { prisma } from '../lib/prisma.js';
import { E } from '../lib/errors.js';
import { audit } from '../lib/settings.js';
import { TZ, dbDate, fromDbDate } from '../lib/time.js';
import { personName } from '../lib/dto.js';

/* The month's money, as the admin reads it on the home screen:
     takings  — payments completed that month, less refunds given that month
     payouts  — what the studio paid its instructors and therapists that month
     expenses — the studio's own costs entered by hand (rent, electricity, water…)
     profit   — takings less payouts less expenses
   Every figure has its list behind it, one line per payment or payout. */

const ADMIN = ['ADMIN'] as const;
const zMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM');

/** The month as instants (for payments) and as calendar days (for payouts). */
function monthRange(month: string) {
  const start = DateTime.fromISO(`${month}-01`, { zone: TZ }).startOf('month');
  const next = start.plus({ months: 1 });
  return { from: start.toUTC().toJSDate(), to: next.toUTC().toJSDate(), dayFrom: dbDate(start.toISODate()!), dayTo: dbDate(next.toISODate()!) };
}

const nameOf = async (ids: (string | null | undefined)[]) => {
  const list = [...new Set(ids.filter((x): x is string => !!x))];
  const users = list.length ? await prisma.user.findMany({ where: { id: { in: list } }, include: { profile: true } }) : [];
  return new Map(users.map((u) => [u.id, personName(u.profile, u.email)]));
};

async function revenue(month: string) {
  const r = monthRange(month);
  const orderInclude = { user: { include: { profile: true } }, purchase: true, booking: { include: { session: { include: { classType: true } } } } } as const;
  const [payments, refunds] = await Promise.all([
    prisma.payment.findMany({
      where: { status: { in: ['COMPLETED', 'REFUNDED'] }, completedAt: { gte: r.from, lt: r.to } },
      include: { order: { include: orderInclude } },
      orderBy: { completedAt: 'desc' },
    }),
    prisma.refund.findMany({ where: { createdAt: { gte: r.from, lt: r.to } }, include: { payment: { include: { order: { include: orderInclude } } } }, orderBy: { createdAt: 'desc' } }),
  ]);
  type O = (typeof payments)[number]['order'];
  const what = (o: O) => ({ product: o.purchase?.nameSnapshot ?? (o.booking ? o.booking.session.classType.name : null), classAt: o.booking?.session.startsAt ?? null });
  const names = await nameOf([...payments.map((p) => p.confirmedById), ...refunds.map((x) => x.actorId)]);
  const lines = [
    ...payments.map((p) => ({
      kind: 'PAYMENT' as const,
      id: p.id,
      at: p.completedAt!,
      amount: p.amount,
      method: p.method,
      clientId: p.order.userId,
      client: personName(p.order.user.profile, p.order.user.email),
      ...what(p.order),
      reference: p.order.reference,
      note: p.note,
      recordedBy: p.confirmedById ? (names.get(p.confirmedById) ?? null) : null,
    })),
    ...refunds.map((x) => ({
      kind: 'REFUND' as const,
      id: x.id,
      at: x.createdAt,
      amount: -x.amount,
      method: x.payment.method,
      clientId: x.payment.order.userId,
      client: personName(x.payment.order.user.profile, x.payment.order.user.email),
      ...what(x.payment.order),
      reference: x.payment.order.reference,
      note: x.reason,
      recordedBy: names.get(x.actorId) ?? null,
    })),
  ].sort((a, b) => +b.at - +a.at);
  const gross = payments.reduce((s, p) => s + p.amount, 0);
  const refunded = refunds.reduce((s, x) => s + x.amount, 0);
  const byMethod: Record<string, number> = {};
  for (const p of payments) byMethod[p.method] = (byMethod[p.method] ?? 0) + p.amount;
  return { gross, refunded, net: gross - refunded, count: payments.length, byMethod, lines };
}

async function payouts(month: string) {
  const r = monthRange(month);
  const rows = await prisma.staffPayout.findMany({
    where: { paidOn: { gte: r.dayFrom, lt: r.dayTo } },
    include: { staff: { include: { user: { include: { profile: true } } } }, session: { include: { classType: true } } },
    orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
  });
  const names = await nameOf(rows.map((p) => p.createdById));
  const lines = rows.map((p) => ({
    id: p.id,
    staffId: p.staffId,
    staff: personName(p.staff.user.profile, p.staff.user.email),
    role: p.staff.isInstructor && p.staff.isTherapist ? 'BOTH' : p.staff.isTherapist ? 'THERAPIST' : 'INSTRUCTOR',
    amount: p.amount,
    paidOn: fromDbDate(p.paidOn),
    method: p.method,
    note: p.note,
    recordedBy: p.createdById ? (names.get(p.createdById) ?? null) : null,
    // Added by the app for a class; it carries the class.
    auto: !!p.sessionId,
    classAt: p.session?.startsAt ?? null,
    className: p.session?.classType.name ?? null,
    createdAt: p.createdAt,
  }));
  const byStaff = new Map<string, { staffId: string; staff: string; total: number; count: number }>();
  for (const l of lines) {
    const s = byStaff.get(l.staffId) ?? { staffId: l.staffId, staff: l.staff, total: 0, count: 0 };
    s.total += l.amount;
    s.count += 1;
    byStaff.set(l.staffId, s);
  }
  return { total: lines.reduce((s, l) => s + l.amount, 0), count: lines.length, byStaff: [...byStaff.values()].sort((a, b) => b.total - a.total), lines };
}

async function expenses(month: string) {
  const r = monthRange(month);
  const rows = await prisma.expense.findMany({ where: { paidOn: { gte: r.dayFrom, lt: r.dayTo } }, orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }] });
  const names = await nameOf(rows.map((x) => x.createdById));
  const lines = rows.map((x) => ({
    id: x.id,
    category: x.category,
    amount: x.amount,
    currency: x.currency,
    amountEur: x.amountEurCents === null ? null : x.amountEurCents / 100,
    eurRate: x.eurRate,
    paidOn: fromDbDate(x.paidOn),
    method: x.method,
    note: x.note,
    recordedBy: x.createdById ? (names.get(x.createdById) ?? null) : null,
  }));
  const byCat = new Map<string, { category: string; total: number; count: number }>();
  for (const l of lines) {
    const c = byCat.get(l.category) ?? { category: l.category, total: 0, count: 0 };
    c.total += l.amount;
    c.count += 1;
    byCat.set(l.category, c);
  }
  return { total: lines.reduce((s, l) => s + l.amount, 0), count: lines.length, byCategory: [...byCat.values()].sort((a, b) => b.total - a.total), eurRate: EUR_RATE, lines };
}

/** The studio's fixed rate for costs paid in euros: lek per euro. */
export const EUR_RATE = 85;

const expenseBody = z
  .object({
    category: z.enum(['RENT', 'ELECTRICITY', 'WATER', 'INTERNET', 'SUPPLIES', 'MAINTENANCE', 'TAXES', 'OTHER']),
    currency: z.enum(['ALL', 'EUR']).default('ALL'),
    // In lek (currency ALL)…
    amount: z.number().int().min(1).max(100_000_000).optional(),
    // …or in euros, up to the cent (currency EUR).
    amountEur: z.number().min(0.01).max(1_000_000).optional(),
    paidOn: zDate,
    method: z.enum(['CASH', 'BANK']).default('CASH'),
    note: z.string().trim().max(300).optional(),
  })
  .refine((b) => (b.currency === 'EUR' ? b.amountEur !== undefined : b.amount !== undefined), { message: 'Amount required', path: ['amount'] });

/** What is stored: always the lek amount; for euros also the cents and the rate. */
function expenseData(b: z.infer<typeof expenseBody>) {
  const money =
    b.currency === 'EUR'
      ? { currency: 'EUR' as const, amountEurCents: Math.round(b.amountEur! * 100), eurRate: EUR_RATE, amount: Math.round((Math.round(b.amountEur! * 100) * EUR_RATE) / 100) }
      : { currency: 'ALL' as const, amountEurCents: null, eurRate: null, amount: b.amount! };
  return { category: b.category, ...money, paidOn: dbDate(b.paidOn), method: b.method, note: b.note || null };
}

const payoutBody = z.object({
  staffId: z.uuid(),
  amount: z.number().int().min(0).max(10_000_000),
  paidOn: zDate,
  method: z.enum(['CASH', 'BANK']).default('CASH'),
  note: z.string().trim().max(300).optional(),
});

export async function adminFinanceRoutes(app: FastifyInstance) {
  route(app, { method: 'GET', url: '/admin/finance/summary', access: [...ADMIN], summary: "A month's takings, staff payouts and profit", tags: ['admin-finance'], query: z.object({ month: zMonth }) }, async ({ query }) => {
    const [rev, pay, exp] = await Promise.all([revenue(query.month), payouts(query.month), expenses(query.month)]);
    return {
      month: query.month,
      revenue: { gross: rev.gross, refunded: rev.refunded, net: rev.net, count: rev.count, byMethod: rev.byMethod },
      payouts: { total: pay.total, count: pay.count, byStaff: pay.byStaff },
      expenses: { total: exp.total, count: exp.count, byCategory: exp.byCategory },
      profit: rev.net - pay.total - exp.total,
    };
  });

  route(app, { method: 'GET', url: '/admin/finance/revenue', access: [...ADMIN], summary: "Every payment and refund in a month", tags: ['admin-finance'], query: z.object({ month: zMonth }) }, ({ query }) => revenue(query.month));

  route(app, { method: 'GET', url: '/admin/finance/payouts', access: [...ADMIN], summary: 'Every staff payout in a month', tags: ['admin-finance'], query: z.object({ month: zMonth }) }, ({ query }) => payouts(query.month));

  route(app, { method: 'GET', url: '/admin/finance/expenses', access: [...ADMIN], summary: "The studio's own costs in a month", tags: ['admin-finance'], query: z.object({ month: zMonth }) }, ({ query }) => expenses(query.month));

  route(app, { method: 'POST', url: '/admin/expenses', access: [...ADMIN], summary: 'Record a cost: rent, electricity, water…', tags: ['admin-finance'], body: expenseBody }, async ({ body, user }) => {
    const x = await prisma.expense.create({ data: { ...expenseData(body), createdById: user.id } });
    await audit(prisma, user.id, 'expense.create', 'expense', x.id, body);
    return { id: x.id };
  });

  route(app, { method: 'PUT', url: '/admin/expenses/:id', access: [...ADMIN], summary: 'Correct a recorded cost', tags: ['admin-finance'], params: zIdParams, body: expenseBody }, async ({ params, body, user }) => {
    const before = await prisma.expense.findUnique({ where: { id: params.id } });
    if (!before) throw E.notFound('Expense');
    await prisma.expense.update({ where: { id: params.id }, data: expenseData(body) });
    await audit(prisma, user.id, 'expense.update', 'expense', params.id, { before: { ...before, paidOn: fromDbDate(before.paidOn) }, after: body } as never);
    return { id: params.id };
  });

  route(app, { method: 'DELETE', url: '/admin/expenses/:id', access: [...ADMIN], summary: 'Delete a recorded cost', tags: ['admin-finance'], params: zIdParams }, async ({ params, user }) => {
    const before = await prisma.expense.findUnique({ where: { id: params.id } });
    if (!before) throw E.notFound('Expense');
    await prisma.expense.delete({ where: { id: params.id } });
    await audit(prisma, user.id, 'expense.delete', 'expense', params.id, { ...before, paidOn: fromDbDate(before.paidOn) } as never);
    return { ok: true };
  });

  const assertStaff = async (staffId: string) => {
    if (!(await prisma.staffProfile.findUnique({ where: { userId: staffId } }))) throw E.notFound('Staff member');
  };

  route(app, { method: 'POST', url: '/admin/payouts', access: [...ADMIN], summary: 'Record a payment made to an instructor or therapist', tags: ['admin-finance'], body: payoutBody }, async ({ body, user }) => {
    await assertStaff(body.staffId);
    const p = await prisma.staffPayout.create({ data: { staffId: body.staffId, amount: body.amount, paidOn: dbDate(body.paidOn), method: body.method, note: body.note || null, createdById: user.id } });
    await audit(prisma, user.id, 'payout.create', 'staff_payout', p.id, body);
    return { id: p.id };
  });

  route(app, { method: 'PUT', url: '/admin/payouts/:id', access: [...ADMIN], summary: 'Correct a recorded staff payout', tags: ['admin-finance'], params: zIdParams, body: payoutBody }, async ({ params, body, user }) => {
    const before = await prisma.staffPayout.findUnique({ where: { id: params.id } });
    if (!before) throw E.notFound('Payout');
    await assertStaff(body.staffId);
    await prisma.staffPayout.update({ where: { id: params.id }, data: { staffId: body.staffId, amount: body.amount, paidOn: dbDate(body.paidOn), method: body.method, note: body.note || null } });
    await audit(prisma, user.id, 'payout.update', 'staff_payout', params.id, { before: { ...before, paidOn: fromDbDate(before.paidOn) }, after: body } as never);
    return { id: params.id };
  });

  route(app, { method: 'DELETE', url: '/admin/payouts/:id', access: [...ADMIN], summary: 'Delete a recorded staff payout', tags: ['admin-finance'], params: zIdParams }, async ({ params, user }) => {
    const before = await prisma.staffPayout.findUnique({ where: { id: params.id } });
    if (!before) throw E.notFound('Payout');
    // The app would add it again after the next check; change its amount instead (0 if she was not paid).
    if (before.sessionId) throw E.conflict('AUTO_PAYOUT', 'This payment comes from a class; change its amount instead');
    await prisma.staffPayout.delete({ where: { id: params.id } });
    await audit(prisma, user.id, 'payout.delete', 'staff_payout', params.id, { ...before, paidOn: fromDbDate(before.paidOn) } as never);
    return { ok: true };
  });
}
