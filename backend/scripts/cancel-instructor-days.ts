/**
 * Cancel every class an instructor teaches on some days (she is away).
 * Uses the same path as cancelling a class in admin: places released, sessions
 * returned to packages, clients and the instructor told. Classes that have
 * already started are left alone.
 *
 *   INSTRUCTOR=Neda DATES=2026-12-16,2026-12-17,2026-12-18 npx tsx scripts/cancel-instructor-days.ts            preview
 *   … --apply                                                                                                     do it
 */
import { prisma } from '../src/lib/prisma.js';
import { studioDayRange, formatStudio } from '../src/lib/time.js';
import { cancelSession } from '../src/services/booking.js';

const APPLY = process.argv.includes('--apply');

async function main() {
  const who = process.env.INSTRUCTOR?.trim();
  const dates = (process.env.DATES ?? '').split(',').map((d) => d.trim()).filter(Boolean);
  if (!who || !dates.length) throw new Error('Set INSTRUCTOR and DATES.');
  const staff = await prisma.staffProfile.findMany({
    where: { isInstructor: true, user: { profile: { firstName: { equals: who, mode: 'insensitive' } } } },
    include: { user: { include: { profile: true } } },
  });
  if (staff.length !== 1) throw new Error(`Expected one instructor called ${who}, found ${staff.length}`);
  const inst = staff[0];
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' } });
  if (!admin) throw new Error('No admin to record the change under');
  console.log(`${APPLY ? 'APPLYING' : 'PREVIEW'} — ${inst.user.profile?.firstName} ${inst.user.profile?.lastName}, ${dates.join(', ')}`);

  const now = new Date();
  let cancelled = 0, told = 0;
  for (const d of dates) {
    const { from, to } = studioDayRange(d);
    const sessions = await prisma.classSession.findMany({
      where: { instructorId: inst.userId, startsAt: { gte: from, lt: to } },
      orderBy: { startsAt: 'asc' },
      include: { bookings: { where: { status: 'BOOKED' }, include: { user: { include: { profile: true } } } } },
    });
    if (!sessions.length) console.log(`  ${d}: no classes`);
    for (const s of sessions) {
      const when = formatStudio(s.startsAt, 'EEE d LLL HH:mm');
      const people = s.bookings.map((b) => `${b.user.profile?.firstName ?? ''} ${b.user.profile?.lastName ?? ''}`.trim()).join(', ') || '—';
      if (s.status !== 'SCHEDULED') { console.log(`  ${when}  already ${s.status}`); continue; }
      if (s.startsAt <= now) { console.log(`  ${when}  already started — left alone (${people})`); continue; }
      if (APPLY) {
        const r = await cancelSession(s.id, admin.id, `${inst.user.profile?.firstName} away`);
        cancelled++; told += r.affected;
        console.log(`  ${when}  CANCELLED · ${r.affected} booking(s) returned: ${people}`);
      } else {
        console.log(`  ${when}  would cancel · booked: ${people}`);
      }
    }
  }
  if (APPLY) console.log(`DONE: ${cancelled} classes cancelled, ${told} bookings returned to packages.`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
