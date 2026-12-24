import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { route, zDate } from '../lib/http.js';
import { prisma } from '../lib/prisma.js';
import { E } from '../lib/errors.js';
import { formatStudio, studioDate, studioDayRange } from '../lib/time.js';
import { personName } from '../lib/dto.js';
import { env } from '../env.js';
import { hmac, safeEqual } from '../lib/crypto.js';
import { historyPdf } from '../services/history-pdf.js';

const range = z.object({ from: zDate, to: zDate });

/** Classes that took place (at least one participant) in a range, for one instructor or all. */
async function takenPlace(from: string, to: string, instructorId?: string) {
  const { start, end } = bounds(from, to);
  const now = new Date();
  return prisma.classSession.findMany({
    where: {
      startsAt: { gte: start, lt: end < now ? end : now },
      status: { not: 'CANCELLED' },
      bookings: { some: { status: 'BOOKED' } },
      ...(instructorId ? { instructorId } : {}),
    },
    include: {
      classType: { select: { name: true } },
      instructor: { include: { user: { include: { profile: true } } } },
      bookings: { where: { status: 'BOOKED' }, select: { attendance: { select: { status: true } }, user: { select: { profile: true } } }, orderBy: { bookedAt: 'asc' } },
    },
    orderBy: { startsAt: 'desc' },
    take: 1000,
  });
}

/* The PDF is opened as a plain link (a browser tab, the phone's viewer), which
   cannot carry the sign-in header. So the signed-in user asks for a link that
   names exactly what she may see, signed and good for five minutes. */
const EXPORT_KEY = () => env.JWT_SECRET + ':history-export';
type ExportClaim = { from: string; to: string; instructorId?: string; exp: number };
const signExport = (c: ExportClaim) => {
  const body = Buffer.from(JSON.stringify(c)).toString('base64url');
  return `${body}.${hmac(EXPORT_KEY(), body)}`;
};
function readExport(t: string): ExportClaim {
  const [body, sig] = t.split('.');
  if (!body || !sig || !safeEqual(hmac(EXPORT_KEY(), body), sig)) throw E.forbidden();
  const c = JSON.parse(Buffer.from(body, 'base64url').toString()) as ExportClaim;
  if (!(c.exp > Date.now())) throw E.forbidden();
  return c;
}
const MONTHS_SQ = ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nëntor', 'dhjetor'];
const periodText = (from: string, to: string) => {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  if (fd === 1 && fy === ty && fm === tm && td === lastDay) return `${MONTHS_SQ[fm - 1][0].toUpperCase()}${MONTHS_SQ[fm - 1].slice(1)} ${fy}`;
  return `${fd} ${MONTHS_SQ[fm - 1]} ${fy} – ${td} ${MONTHS_SQ[tm - 1]} ${ty}`;
};
const MAX_DAYS = 62;

function bounds(from: string, to: string) {
  if (to < from) throw E.badRequest('BAD_RANGE', '"to" is before "from"');
  const start = studioDayRange(from).from;
  const end = studioDayRange(to).to;
  if (+end - +start > MAX_DAYS * 86_400_000) throw E.badRequest('BAD_RANGE', `At most ${MAX_DAYS} days at a time`);
  return { start, end };
}

/** The month calendar's marks, and the record of classes that took place. */
export async function calendarRoutes(app: FastifyInstance) {
  route(
    app,
    {
      method: 'GET',
      url: '/calendar/days',
      // A guest browsing the timetable sees which days have classes; "mine" stays 0.
      access: 'optional',
      summary: 'Per day in a range: classes, places booked, and (client) her own bookings — for marking the month calendar',
      tags: ['classes'],
      query: range,
    },
    async ({ viewer: user, query }) => {
      const { start, end } = bounds(query.from, query.to);
      // A client sees the classes she can book and her own; staff the classes they teach; admins everything.
      const where: Prisma.ClassSessionWhereInput = {
        startsAt: { gte: start, lt: end },
        status: { not: 'CANCELLED' },
        // A class with no instructor is off and marks no day, unless someone is still booked in it.
        OR: user ? [{ instructorId: { not: null } }, { bookings: { some: { status: 'BOOKED' } } }] : [{ instructorId: { not: null } }],
        ...(user?.role === 'STAFF' ? { instructorId: user.id } : {}),
      };
      const sessions = await prisma.classSession.findMany({
        where,
        select: {
          startsAt: true,
          _count: { select: { bookings: { where: { status: 'BOOKED' } } } },
          ...(user?.role === 'CLIENT' ? { bookings: { where: { userId: user.id, status: 'BOOKED' }, select: { id: true } } } : {}),
        },
      });
      const days = new Map<string, { date: string; classes: number; booked: number; mine: number }>();
      for (const s of sessions) {
        const date = studioDate(s.startsAt);
        const d = days.get(date) ?? { date, classes: 0, booked: 0, mine: 0 };
        d.classes++;
        d.booked += s._count.bookings;
        d.mine += (s as { bookings?: unknown[] }).bookings?.length ?? 0;
        days.set(date, d);
      }
      return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
    },
  );

  route(
    app,
    {
      method: 'GET',
      url: '/classes/history',
      access: ['STAFF', 'ADMIN'],
      summary: 'Classes that took place with at least one participant — an instructor her own, an admin everyone’s',
      tags: ['staff'],
      query: range.extend({ instructorId: z.uuid().optional() }),
    },
    async ({ user, query }) => {
      const instructorId = user.role === 'STAFF' ? user.id : query.instructorId;
      const rows = await takenPlace(query.from, query.to, instructorId);
      const classes = rows.map((s) => ({
        id: s.id,
        date: studioDate(s.startsAt),
        start: formatStudio(s.startsAt, 'HH:mm'),
        end: formatStudio(s.endsAt, 'HH:mm'),
        className: s.classType.name,
        instructor: s.instructor ? personName(s.instructor.user.profile) : null,
        participants: s.bookings.length,
        present: s.bookings.filter((b) => b.attendance?.status === 'PRESENT').length,
        absent: s.bookings.filter((b) => b.attendance?.status === 'ABSENT').length,
      }));
      return {
        classes,
        totals: { classes: classes.length, participants: classes.reduce((n, c) => n + c.participants, 0), hours: Math.round(rows.reduce((n, s) => n + (+s.endsAt - +s.startsAt), 0) / 360_000) / 10 },
      };
    },
  );

  route(
    app,
    {
      method: 'POST',
      url: '/classes/history/export',
      access: ['STAFF', 'ADMIN'],
      summary: 'A five-minute link to the PDF of the classes that took place (an instructor: her own)',
      tags: ['staff'],
      body: range.extend({ instructorId: z.uuid().optional() }),
    },
    async ({ user, body }) => {
      bounds(body.from, body.to);
      const instructorId = user.role === 'STAFF' ? user.id : body.instructorId;
      return { path: `/classes/history.pdf?t=${signExport({ from: body.from, to: body.to, instructorId, exp: Date.now() + 5 * 60_000 })}` };
    },
  );

  route(
    app,
    { method: 'GET', url: '/classes/history.pdf', access: 'public', summary: 'The PDF itself, from a link made by /classes/history/export', tags: ['staff'], query: z.object({ t: z.string().max(2000) }) },
    async ({ query, reply }) => {
      const c = readExport(query.t);
      const rows = await takenPlace(c.from, c.to, c.instructorId);
      const scope = c.instructorId ? (personName(rows[0]?.instructor?.user.profile) || (await prisma.userProfile.findUnique({ where: { userId: c.instructorId } }).then((p) => personName(p)))) : 'Të gjitha instruktoret';
      const pdf = await historyPdf({
        title: 'Klasat e zhvilluara',
        period: periodText(c.from, c.to),
        scope: scope || '—',
        classes: rows.map((s) => ({
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          className: s.classType.name,
          instructor: s.instructor ? personName(s.instructor.user.profile) : null,
          participants: s.bookings.map((b) => personName(b.user.profile, 'Kliente').replace(/\s+-$/, '')),
        })),
      });
      const name = `DUA-klasat-${c.from}_${c.to}.pdf`;
      reply.header('Content-Type', 'application/pdf').header('Content-Disposition', `inline; filename="${name}"`).header('Cache-Control', 'no-store');
      return reply.send(pdf);
    },
  );
}
