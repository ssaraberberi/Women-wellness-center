/** Read-only: one client's packages, sessions left, recent bookings and payments. NAME="Junida Katroshi" */
import { prisma } from '../src/lib/prisma.js';
import { formatStudio } from '../src/lib/time.js';

const f = (d: Date | null | undefined) => (d ? formatStudio(d, 'EEE d LLL HH:mm') : '—');

async function main() {
  for (const name of (process.env.NAME ?? '').split(',')) await one(name);
}

async function one(name: string) {
  const [first, ...rest] = name.trim().split(/\s+/);
  const users = await prisma.user.findMany({
    where: { role: 'CLIENT', profile: { firstName: { equals: first, mode: 'insensitive' }, ...(rest.length ? { lastName: { contains: rest.join(' '), mode: 'insensitive' } } : {}) } },
    include: { profile: true },
  });
  for (const u of users) {
    console.log(`=== ${u.profile?.firstName} ${u.profile?.lastName} (${u.id}) morningOnly=${u.profile?.morningOnly}`);
    const purchases = await prisma.membershipPurchase.findMany({ where: { userId: u.id }, include: { wallet: true, order: { include: { payments: true } } }, orderBy: { createdAt: 'asc' } });
    for (const p of purchases) console.log(`PKG ${p.nameSnapshot} ${p.status} ${f(p.startsAt)}→${f(p.expiresAt)} wallet ${p.wallet?.remaining}/${p.wallet?.total} order ${p.order?.reference} ${p.order?.status} total ${p.order?.total} disc ${p.order?.discount}`);
    const bookings = await prisma.classBooking.findMany({ where: { userId: u.id }, include: { session: true, attendance: true, order: { include: { payments: true } } }, orderBy: { session: { startsAt: 'asc' } } });
    for (const b of bookings) console.log(`BOOK ${f(b.session.startsAt)} ${b.status} src=${b.source} wallet=${b.walletId ? 'yes' : 'no'} credits=${b.creditsUsed} att=${b.attendance?.status ?? '—'} order=${b.order ? `${b.order.reference} ${b.order.status} ${b.order.total} pays=${b.order.payments.map((x) => `${x.method}:${x.status}:${x.amount}`).join(',')}` : '—'} id=${b.id}`);
    const tx = await prisma.creditTransaction.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'asc' } });
    for (const x of tx) console.log(`TX ${f(x.createdAt)} ${x.type} ${x.delta} → ${x.balanceAfter} ${x.reason ?? ''}`);
    const orders = await prisma.order.findMany({ where: { userId: u.id }, include: { payments: true }, orderBy: { createdAt: 'asc' } });
    for (const o of orders) console.log(`ORDER ${o.reference} ${o.status} total ${o.total} disc ${o.discount} ${f(o.createdAt)} pays=${o.payments.map((x) => `${x.method}:${x.status}:${x.amount}@${f(x.completedAt)}`).join(',')}`);
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
