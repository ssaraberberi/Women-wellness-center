/** Make a throwaway client, delete her through the app's API call, and show what is left. */
import { prisma } from '../src/lib/prisma.js';
import { hashPassword, loginCode } from '../src/lib/password.js';

const API = 'https://api-prod-production-19a0.up.railway.app';
async function main() {
  const code = loginCode();
  const username = `deletion.check.${Date.now()}`;
  const u = await prisma.user.create({ data: { username, role: 'CLIENT', status: 'ACTIVE', passwordHash: await hashPassword(code), profile: { create: { firstName: 'Deletion', lastName: 'Check', phone: '+355690000000' } }, notificationPrefs: { create: {} } } });
  const login = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: username, password: code }) }).then((r) => r.json()) as { accessToken?: string };
  const del = await fetch(`${API}/me/deletion-request`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${login.accessToken}` }, body: '{}' });
  const after = await prisma.user.findUnique({ where: { id: u.id }, include: { profile: true } });
  const again = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: username, password: code }) });
  console.log(`login ${login.accessToken ? 'ok' : 'FAILED'} · delete ${del.status} · now: ${after?.status}, ${after?.profile?.firstName} ${after?.profile?.lastName}, email ${after?.email}, username ${after?.username}, phone ${after?.profile?.phone} · sign in again: ${again.status}`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
