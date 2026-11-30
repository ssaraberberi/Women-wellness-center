/**
 * Move a client's booking from one class to another (she came at another
 * time). The booking keeps its session from the package, its source and its
 * attendance; nobody is notified. Optionally gives the target class an
 * instructor if it has none.
 *
 *   CLIENT_ID=… FROM_AT="2026-11-05 17:00" TO_AT="2026-11-05 18:00" [INSTRUCTOR=Almira] npx tsx scripts/move-booking.ts            preview
 *   … --apply                                                                                                                         do it
 */
import { DateTime } from 'luxon';
import { prisma } from '../src/lib/prisma.js';
import { TZ, formatStudio } from '../src/lib/time.js';
import { audit } from '../src/lib/settings.js';

const APPLY = process.argv.includes('--apply');
const at = (s?: string) => DateTime.fromFormat(s ?? '', 'yyyy-MM-dd HH:mm', { zone: TZ });

async function main() {
  const clientId = process.env.CLIENT_ID?.trim();
  const from = at(process.env.FROM_AT), to = at(process.env.TO_AT);
  if (!clientId || !from.isValid || !to.isValid) throw new Error('Set CLIENT_ID, FROM_AT and TO_AT ("yyyy-MM-dd HH:mm").');
  const [src, dst] = await Promise.all(
    [from, to].map((d) => prisma.classSession.findFirst({ where: { startsAt: d.toJSDate(), status: { not: 'CANCELLED' } }, include: { instructor: { include: { user: { include: { profile: true } } } }, bookings: { where: { status: 'BOOKED' }, include: { user: { include: { profile: true } } } } } })),
  );
  if (!src || !dst) throw new Error(`No class at ${!src ? process.env.FROM_AT : process.env.TO_AT}`);
  const b = src.bookings.find((x) => x.userId === clientId);
  if (!b) throw new Error('She has no booking in the first class');
  if (dst.bookings.some((x) => x.userId === clientId)) throw new Error('She is already in the second class');
  if (dst.bookings.length >= dst.capacity) throw new Error('The second class is full');
  const name = (s: typeof src) => s.instructor?.user.profile ? `${s.instructor.user.profile.firstName} ${s.instructor.user.profile.lastName}`.trim() : '—';
  let teacher: { userId: string; name: string } | null = null;
  if (process.env.INSTRUCTOR && !dst.instructorId) {
    const f = await prisma.staffProfile.findMany({ where: { isInstructor: true, active: true, user: { profile: { firstName: { equals: process.env.INSTRUCTOR, mode: 'insensitive' } } } }, include: { user: { include: { profile: true } } } });
    if (f.length !== 1) throw new Error(`Expected one instructor ${process.env.INSTRUCTOR}, found ${f.length}`);
    teacher = { userId: f[0].userId, name: `${f[0].user.profile?.firstName} ${f[0].user.profile?.lastName}`.trim() };
  }
  console.log(APPLY ? 'Applying:' : 'Preview — nothing is changed without --apply:');
  console.log(`  ${b.user.profile?.firstName} ${b.user.profile?.lastName}`);
  console.log(`  from ${formatStudio(src.startsAt, 'EEE d LLL HH:mm')} (${name(src)}): ${src.bookings.map((x) => x.user.profile?.firstName).join(', ')}`);
  console.log(`  to   ${formatStudio(dst.startsAt, 'EEE d LLL HH:mm')} (${teacher ? `${name(dst)} → ${teacher.name}` : name(dst)}): ${dst.bookings.map((x) => x.user.profile?.firstName).join(', ') || '—'}`);
  if (!APPLY) return;
  const admin = (await prisma.user.findFirst({ where: { role: 'ADMIN', status: 'ACTIVE', isOwner: true } })) ?? (await prisma.user.findFirst({ where: { role: 'ADMIN', status: 'ACTIVE' } }));
  await prisma.$transaction(async (tx) => {
    if (teacher) await tx.classSession.update({ where: { id: dst.id }, data: { instructorId: teacher.userId, detached: true } });
    await tx.classBooking.update({ where: { id: b.id }, data: { sessionId: dst.id } });
    if (admin) await audit(tx, admin.id, 'booking.move', 'class_booking', b.id, { from: src.id, to: dst.id });
  });
  console.log('Done.');
}

main()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
