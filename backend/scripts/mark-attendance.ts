/**
 * Mark one class booking PRESENT (or ABSENT), as the studio owner. No credit is moved:
 * the credit is taken when the class is booked.
 *   BOOKING=<booking id> [STATUS=PRESENT|ABSENT] npx tsx scripts/mark-attendance.ts
 */
import { prisma } from '../src/lib/prisma.js';
import { formatStudio } from '../src/lib/time.js';

async function main() {
  const id = process.env.BOOKING ?? ''; const status = (process.env.STATUS ?? 'PRESENT') as 'PRESENT' | 'ABSENT';
  const b = await prisma.classBooking.findUnique({ where: { id }, include: { session: true, user: { include: { profile: true } }, wallet: true } });
  if (!b || b.status !== 'BOOKED') throw new Error('booking not found or not BOOKED');
  const owner = await prisma.user.findFirst({ where: { isOwner: true }, orderBy: { createdAt: 'asc' } });
  if (!owner) throw new Error('no owner');
  const row = await prisma.classAttendance.upsert({ where: { bookingId: b.id }, update: { status, markedById: owner.id, markedAt: new Date() }, create: { bookingId: b.id, status, markedById: owner.id } });
  console.log(`${b.user.profile?.firstName} ${b.user.profile?.lastName} · ${formatStudio(b.session.startsAt, 'EEE d LLL HH:mm')} · attendance ${row.status} · credits used ${b.creditsUsed} · package left ${b.wallet?.remaining ?? '—'}`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
