/**
 * Remove the attendance mark from bookings (back to plain "Booked"). Credits are not touched.
 *   BOOKINGS=<id>,<id> npx tsx scripts/clear-attendance.ts
 */
import { prisma } from '../src/lib/prisma.js';
import { formatStudio } from '../src/lib/time.js';

async function main() {
  for (const id of (process.env.BOOKINGS ?? '').split(',').filter(Boolean)) {
    const b = await prisma.classBooking.findUnique({ where: { id }, include: { session: true, attendance: true, wallet: true } });
    if (!b) { console.log(`${id}: not found`); continue; }
    if (b.attendance) await prisma.classAttendance.delete({ where: { bookingId: id } });
    console.log(`${formatStudio(b.session.startsAt, 'EEE d LLL HH:mm')} · ${b.status} · attendance was ${b.attendance?.status ?? '—'}, now — · package left ${b.wallet?.remaining ?? '—'}`);
  }
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
