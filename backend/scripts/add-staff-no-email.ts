/**
 * A team member who has no email: she signs in with a username (from her name)
 * and a DUA code, printed once here for the admin to hand over.
 * FIRST=Sidorela LAST= THERAPIST=1 INSTRUCTOR=0
 */
import { prisma } from '../src/lib/prisma.js';
import { hashPassword, loginCode } from '../src/lib/password.js';
import { uniqueUsername } from '../src/lib/username.js';

async function main() {
  const first = (process.env.FIRST ?? '').trim();
  const last = (process.env.LAST ?? '').trim();
  if (!first) throw new Error('FIRST is required');
  const same = await prisma.user.findMany({ where: { profile: { firstName: { equals: first, mode: 'insensitive' } } }, include: { profile: true, staffProfile: true } });
  for (const u of same) console.log(`ALREADY: ${u.profile?.firstName} ${u.profile?.lastName} · ${u.role} · ${u.status} · staff ${u.staffProfile ? 'yes' : 'no'}`);
  if (same.some((u) => u.role !== 'CLIENT')) throw new Error('Someone with this name is already on the team; nothing created.');
  const code = loginCode();
  const username = await uniqueUsername(prisma, first, last);
  const u = await prisma.user.create({
    data: {
      username,
      role: 'STAFF',
      status: 'ACTIVE',
      passwordHash: await hashPassword(code),
      profile: { create: { firstName: first, lastName: last } },
      notificationPrefs: { create: {} },
      staffProfile: { create: { isTherapist: process.env.THERAPIST === '1', isInstructor: process.env.INSTRUCTOR === '1', active: true } },
    },
  });
  await prisma.auditLog.create({ data: { action: 'staff.create_no_email', entityType: 'user', entityId: u.id, data: { username, therapist: process.env.THERAPIST === '1', instructor: process.env.INSTRUCTOR === '1' } } });
  console.log(`CREATED ${first} ${last} · username ${username} · code ${code} · id ${u.id}`);
}
main().catch((e) => { console.error('FAILED', e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
