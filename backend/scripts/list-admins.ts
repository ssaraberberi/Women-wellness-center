/** Read-only: admin accounts (id, name, owner flag, masked email). */
import { prisma } from '../src/lib/prisma.js';
async function main() {
  const rows = await prisma.user.findMany({ where: { role: 'ADMIN' }, include: { profile: true }, orderBy: { createdAt: 'asc' } });
  const mask = (e: string | null) => (e ? e.replace(/^(.).*(@.*)$/, '$1***$2') : '—');
  for (const u of rows) console.log(`${u.id} · ${u.profile?.firstName ?? ''} ${u.profile?.lastName ?? ''} · owner=${u.isOwner} · ${u.status} · ${mask(u.email)}`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
