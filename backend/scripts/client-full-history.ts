/** Read-only: a client's whole history — every booking, whether she came, packages, credits. NAME=Mirela */
import { prisma } from '../src/lib/prisma.js';
import { formatStudio } from '../src/lib/time.js';

const f = (d: Date | null | undefined) => (d ? formatStudio(d, 'EEE d LLL yyyy HH:mm') : '—');

async function main() {
  const name = process.env.NAME ?? 'Mirela';
  const users = await prisma.user.findMany({
    where: { role: 'CLIENT', OR: [{ profile: { firstName: { contains: name, mode: 'insensitive' } } }, { profile: { lastName: { contains: name, mode: 'insensitive' } } }] },
    include: { profile: true },
  });
  const now = new Date();
  for (const u of users) {
    console.log(`\n=== ${u.profile?.firstName} ${u.profile?.lastName} · ${u.status} · joined ${f(u.createdAt)} · id ${u.id}`);
    const purchases = await prisma.membershipPurchase.findMany({ where: { userId: u.id }, include: { wallet: true }, orderBy: { createdAt: 'asc' } });
    for (const p of purchases) console.log(`PACKAGE ${p.nameSnapshot} · ${p.status} · ${p.priceSnapshot} L · bought ${f(p.createdAt)} · active ${f(p.activatedAt)} · expires ${f(p.wallet?.expiresAt ?? p.expiresAt)} · credits ${p.wallet ? `${p.wallet.remaining}/${p.wallet.total}` : '—'}`);
    const bookings = await prisma.classBooking.findMany({
      where: { userId: u.id },
      include: { attendance: true, session: { include: { classType: true, instructor: { include: { user: { include: { profile: true } } } } } } },
      orderBy: { session: { startsAt: 'asc' } },
    });
    const tally: Record<string, number> = {};
    for (const b of bookings) {
      const past = b.session.startsAt < now;
      let outcome: string;
      if (b.status === 'BOOKED') outcome = !past ? 'UPCOMING' : b.attendance ? (b.attendance.status === 'PRESENT' ? 'CAME' : 'NO-SHOW (marked absent)') : 'PAST, attendance not marked';
      else outcome = b.status === 'LATE_CANCELLED' ? 'LATE CANCEL (credit kept)' : b.status === 'SESSION_CANCELLED' ? 'CLASS CANCELLED BY STUDIO' : 'CANCELLED IN TIME';
      tally[outcome] = (tally[outcome] ?? 0) + 1;
      const hrs = b.cancelledAt ? ((b.session.startsAt.getTime() - b.cancelledAt.getTime()) / 3600000).toFixed(1) + 'h before' : '';
      console.log(`CLASS ${f(b.session.startsAt)} · ${b.session.classType.name} · ${b.session.instructor?.user.profile?.firstName ?? '—'} · ${outcome} · booked ${f(b.bookedAt)} via ${b.source}${b.cancelledAt ? ` · cancelled ${f(b.cancelledAt)} (${hrs})` : ''}${b.attendance ? ` · marked ${f(b.attendance.markedAt)}` : ''}`);
    }
    console.log('TALLY', JSON.stringify(tally));
    const wl = await prisma.classWaitlist.findMany({ where: { userId: u.id }, include: { session: true }, orderBy: { createdAt: 'asc' } });
    for (const w of wl) console.log(`WAITLIST ${f(w.session.startsAt)} · ${w.status} · joined ${f(w.createdAt)}`);
    const adj = await prisma.creditTransaction.findMany({ where: { userId: u.id, type: { in: ['ADMIN_ADD', 'ADMIN_DEDUCT', 'ADMIN_RESTORE', 'EXPIRE', 'BONUS'] } }, orderBy: { createdAt: 'asc' } });
    for (const t of adj) console.log(`CREDIT ${f(t.createdAt)} ${t.type} ${t.delta} → ${t.balanceAfter} ${t.reason ?? ''}`);
  }
  if (!users.length) console.log('No client matches', name);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
