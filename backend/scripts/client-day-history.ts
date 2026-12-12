/** Read-only: everything one client did around one day's classes. NAME=Aulona DAY=2026-12-12 */
import { prisma } from '../src/lib/prisma.js';
import { formatStudio, studioDayRange } from '../src/lib/time.js';

const f = (d: Date | null | undefined) => (d ? formatStudio(d, 'EEE d LLL HH:mm:ss') : '—');

async function main() {
  const name = process.env.NAME ?? 'Aulona';
  const day = process.env.DAY ?? '2026-12-12';
  const { from, to } = studioDayRange(day);
  const users = await prisma.user.findMany({
    where: { OR: [{ profile: { firstName: { contains: name, mode: 'insensitive' } } }, { profile: { lastName: { contains: name, mode: 'insensitive' } } }, { email: { contains: name, mode: 'insensitive' } }] },
    include: { profile: true },
  });
  const names = new Map<string, string>();
  const who = async (id: string | null | undefined) => {
    if (!id) return '—';
    if (!names.has(id)) {
      const u = await prisma.user.findUnique({ where: { id }, include: { profile: true } });
      names.set(id, u ? `${u.profile?.firstName ?? ''} ${u.profile?.lastName ?? ''} (${u.role})`.trim() : id);
    }
    return names.get(id)!;
  };
  for (const u of users) {
    console.log(`\n=== ${u.profile?.firstName} ${u.profile?.lastName} · ${u.role} · ${u.status} · id ${u.id}`);
    const bookings = await prisma.classBooking.findMany({
      where: { userId: u.id, session: { startsAt: { gte: from, lt: to } } },
      include: { session: { include: { classType: true, instructor: { include: { user: { include: { profile: true } } } } } } },
      orderBy: { bookedAt: 'asc' },
    });
    for (const b of bookings) {
      console.log(`BOOKING class ${f(b.session.startsAt)} ${b.session.classType.name} (instr ${b.session.instructor?.user.profile?.firstName ?? '—'}, session ${b.session.status}) · status ${b.status} · source ${b.source} · booked ${f(b.bookedAt)} · cancelled ${f(b.cancelledAt)} by ${await who(b.cancelledById)} · credits ${b.creditsUsed} refunded ${b.creditRefunded} · id ${b.id}`);
      const tx = await prisma.creditTransaction.findMany({ where: { bookingId: b.id }, orderBy: { createdAt: 'asc' } });
      for (const t of tx) console.log(`   CREDIT ${f(t.createdAt)} ${t.type} ${t.delta > 0 ? '+' : ''}${t.delta} → ${t.balanceAfter} left · by ${await who(t.actorId)} ${t.reason ?? ''}`);
      const logs = await prisma.auditLog.findMany({ where: { entityId: { in: [b.id, b.sessionId] } }, orderBy: { createdAt: 'asc' } });
      for (const l of logs) console.log(`   AUDIT ${f(l.createdAt)} ${l.action} by ${await who(l.actorId)} ${JSON.stringify(l.data ?? {}).slice(0, 200)}`);
    }
    const wl = await prisma.classWaitlist.findMany({ where: { userId: u.id, session: { startsAt: { gte: from, lt: to } } }, include: { session: true } });
    for (const w of wl) console.log(`WAITLIST class ${f(w.session.startsAt)} · ${w.status} · joined ${f(w.createdAt)} · offered ${f(w.offeredAt)} · updated ${f(w.updatedAt)}`);
    const own = await prisma.auditLog.findMany({ where: { OR: [{ actorId: u.id }, { entityId: u.id }], createdAt: { gte: new Date(from.getTime() - 7 * 86400000), lt: to } }, orderBy: { createdAt: 'asc' } });
    for (const l of own) console.log(`USER-AUDIT ${f(l.createdAt)} ${l.action} ${l.entityType} by ${await who(l.actorId)} ${JSON.stringify(l.data ?? {}).slice(0, 200)}`);
    const wallets = await prisma.creditWallet.findMany({ where: { userId: u.id }, include: { purchase: true } });
    for (const w of wallets) console.log(`WALLET ${w.purchase.nameSnapshot} · ${w.remaining}/${w.total} · expires ${f(w.expiresAt)} · ${w.purchase.status}`);
  }
  if (!users.length) console.log('No user matches', name);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
