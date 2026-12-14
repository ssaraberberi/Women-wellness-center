/** Read-only: the staff payments already entered, and what class pay would add for December so far. */
import { prisma } from '../src/lib/prisma.js';
import { formatStudio, studioDayRange } from '../src/lib/time.js';
(async () => {
  const pays = await prisma.staffPayout.findMany({ include: { staff: { include: { user: { include: { profile: true } } } } }, orderBy: { paidOn: 'asc' } });
  for (const p of pays) console.log(`EXISTING ${p.paidOn.toISOString().slice(0, 10)} · ${p.staff.user.profile?.firstName} · ${p.amount} · ${p.method} · ${p.note ?? ''}`);
  const s = await prisma.classSession.findMany({
    where: { startsAt: { gte: studioDayRange('2026-12-01').from }, endsAt: { lte: new Date() }, status: { not: 'CANCELLED' }, instructorId: { not: null }, bookings: { some: { status: 'BOOKED' } } },
    include: { instructor: { include: { user: { include: { profile: true } } } } },
    orderBy: { startsAt: 'asc' },
  });
  const by: Record<string, string[]> = {};
  for (const x of s) (by[x.instructor!.user.profile!.firstName] ??= []).push(formatStudio(x.startsAt, 'd LLL HH:mm'));
  for (const [k, v] of Object.entries(by)) console.log(`WOULD-ADD ${k}: ${v.length} classes = ${v.length * 1500} L · ${v.join(', ')}`);
  console.log(`TOTAL ${s.length} classes = ${s.length * 1500} L`);
  await prisma.$disconnect();
})();
