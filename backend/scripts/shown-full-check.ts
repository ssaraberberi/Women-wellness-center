/** Check "show as full" end to end on one empty upcoming class, then put it back. AT="yyyy-MM-dd HH:mm". */
import { DateTime } from 'luxon';
import { prisma } from '../src/lib/prisma.js';
import { TZ } from '../src/lib/time.js';

const API = 'https://api-prod-production-19a0.up.railway.app';
async function seen(date: string, id: string) {
  const r = await fetch(`${API}/public/sessions?from=${date}`).then((x) => x.json()) as { sessions: { id: string; available: number }[] };
  return r.sessions.find((s) => s.id === id)?.available;
}
async function main() {
  const at = DateTime.fromFormat(process.env.AT!, 'yyyy-MM-dd HH:mm', { zone: TZ });
  const s = await prisma.classSession.findFirst({ where: { startsAt: at.toJSDate(), status: 'SCHEDULED' }, include: { _count: { select: { bookings: { where: { status: 'BOOKED' } } } } } });
  if (!s || s._count.bookings || s.shownFull) throw new Error('Pick an empty upcoming class that is not shown as full');
  const date = at.toISODate()!;
  console.log(`before: clients see ${await seen(date, s.id)} places`);
  await prisma.classSession.update({ where: { id: s.id }, data: { shownFull: true } });
  console.log(`on:     clients see ${await seen(date, s.id)} places`);
  await prisma.classSession.update({ where: { id: s.id }, data: { shownFull: false } });
  console.log(`off:    clients see ${await seen(date, s.id)} places`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
