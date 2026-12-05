/** Read-only: upcoming classes with no instructor, and who is booked in them. */
import { prisma } from '../src/lib/prisma.js';
import { formatStudio } from '../src/lib/time.js';

async function main() {
  const rows = await prisma.classSession.findMany({
    where: { status: 'SCHEDULED', instructorId: null, startsAt: { gt: new Date() } },
    include: { bookings: { where: { status: 'BOOKED' }, include: { user: { include: { profile: true } } } } },
    orderBy: { startsAt: 'asc' },
  });
  console.log(`upcoming classes with no instructor: ${rows.length}`);
  for (const r of rows.filter((x) => x.bookings.length)) {
    console.log(`  ${formatStudio(r.startsAt, 'EEE d LLL HH:mm')}: ${r.bookings.map((b) => `${b.user.profile?.firstName} ${b.user.profile?.lastName}`).join(', ')}`);
  }
  const byDay = new Map<string, number>();
  for (const r of rows) byDay.set(formatStudio(r.startsAt, 'EEE'), (byDay.get(formatStudio(r.startsAt, 'EEE')) ?? 0) + 1);
  console.log('by weekday:', JSON.stringify(Object.fromEntries(byDay)));
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
