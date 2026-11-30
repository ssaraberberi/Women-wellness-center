/** Read-only: what /classes/history returns for a month, the same query. MONTH=2026-11 */
import { prisma } from '../src/lib/prisma.js';
import { formatStudio, studioDayRange } from '../src/lib/time.js';

async function main() {
  const m = process.env.MONTH ?? '2026-11';
  const start = studioDayRange(`${m}-01`).from;
  const [y, mo] = m.split('-').map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const end = studioDayRange(`${m}-${String(last).padStart(2, '0')}`).to;
  const now = new Date();
  const rows = await prisma.classSession.findMany({
    where: { startsAt: { gte: start, lt: end < now ? end : now }, status: { not: 'CANCELLED' }, bookings: { some: { status: 'BOOKED' } } },
    include: { instructor: { include: { user: { include: { profile: true } } } }, bookings: { where: { status: 'BOOKED' }, include: { user: { include: { profile: true } } } } },
    orderBy: { startsAt: 'asc' },
  });
  for (const s of rows) console.log(`${formatStudio(s.startsAt, 'EEE d LLL HH:mm')} · ${s.status} · ${s.instructor?.user.profile?.firstName ?? '—'} · ${s.bookings.map((b) => b.user.profile?.firstName).join(', ')}`);
  console.log(`${rows.length} classes, ${rows.reduce((n, s) => n + s.bookings.length, 0)} participants`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
