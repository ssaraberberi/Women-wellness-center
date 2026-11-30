/** Fetch the history PDF the way the app does (a signed five-minute link) and print it base64, for checking. FROM/TO. */
import { env } from '../src/env.js';
import { hmac } from '../src/lib/crypto.js';

async function main() {
  const claim = { from: process.env.FROM ?? '2026-11-01', to: process.env.TO ?? '2026-11-30', exp: Date.now() + 60_000 };
  const body = Buffer.from(JSON.stringify(claim)).toString('base64url');
  const t = `${body}.${hmac(env.JWT_SECRET + ':history-export', body)}`;
  const r = await fetch(`https://api-prod-production-19a0.up.railway.app/classes/history.pdf?t=${t}`);
  const buf = Buffer.from(await r.arrayBuffer());
  console.log(`status ${r.status} ${r.headers.get('content-type')} ${buf.length} bytes`);
  console.log('PDFB64:' + buf.toString('base64'));
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
