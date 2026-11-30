import PDFDocument from 'pdfkit';
import { formatStudio, studioDate } from '../lib/time.js';

export interface HistoryClass {
  startsAt: Date;
  endsAt: Date;
  className: string;
  instructor: string | null;
  participants: string[];
}

const BURGUNDY = '#5E1F33';
const INK = '#2B211E';
const SOFT = '#8A6F66';
const LINE = '#EADCCF';

/**
 * The classes that took place, as a printable record: one block per day and
 * instructor ("8 nëntor 2026, e martë · instruktore Almira Iseberi"), then a
 * line per class: "08:00–08:50   Klient 1, Klient 2, Klient 3".
 * Helvetica covers ë and ç (WinAnsi), so no font file is needed.
 */
export function historyPdf(opts: { title: string; period: string; scope: string; classes: HistoryClass[] }): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 56, bottom: 56, left: 56, right: 56 }, info: { Title: `${opts.title} · ${opts.period}`, Author: 'DUA Pilates & Spa' } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const left = doc.page.margins.left;
  const roomFor = (h: number) => { if (doc.y + h > doc.page.height - doc.page.margins.bottom) doc.addPage(); };

  // Head
  doc.font('Times-Roman').fontSize(26).fillColor(BURGUNDY).text('DUA', left, doc.y, { characterSpacing: 2 });
  doc.font('Helvetica').fontSize(8).fillColor(SOFT).text('PILATES & SPA', { characterSpacing: 3 });
  doc.moveDown(1.2);
  doc.font('Helvetica-Bold').fontSize(16).fillColor(INK).text(opts.title);
  doc.font('Helvetica').fontSize(11).fillColor(SOFT).text(`${opts.period} · ${opts.scope}`);
  doc.moveDown(1);

  if (!opts.classes.length) {
    doc.font('Helvetica').fontSize(11).fillColor(INK).text('Asnjë klasë me pjesëmarrëse në këtë periudhë.');
  }

  // Day + instructor blocks, oldest first, classes by time.
  const sorted = [...opts.classes].sort((a, b) => +a.startsAt - +b.startsAt);
  const blocks: { key: string; date: Date; instructor: string | null; items: HistoryClass[] }[] = [];
  for (const c of sorted) {
    const key = `${studioDate(c.startsAt)}|${c.instructor ?? ''}`;
    let b = blocks.find((x) => x.key === key);
    if (!b) blocks.push((b = { key, date: c.startsAt, instructor: c.instructor, items: [] }));
    b.items.push(c);
  }
  blocks.sort((a, b) => a.key.localeCompare(b.key));

  const timeCol = 92;
  for (const b of blocks) {
    roomFor(64);
    const day = `${formatStudio(b.date, 'd LLLL yyyy', 'sq')}, ${formatStudio(b.date, 'cccc', 'sq')}`;
    doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.6).strokeColor(LINE).stroke();
    doc.moveDown(0.5);
    doc.font('Helvetica-Bold').fontSize(11.5).fillColor(INK).text(day, left, doc.y, { continued: true });
    doc.font('Helvetica').fillColor(SOFT).text(`  ·  ${b.instructor ? `instruktore ${b.instructor}` : 'pa instruktore'}`);
    doc.moveDown(0.35);
    for (const c of b.items) {
      const names = c.participants.length ? c.participants.join(', ') : '—';
      const h = doc.heightOfString(names, { width: width - timeCol }) + 4;
      roomFor(h);
      const y = doc.y;
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(BURGUNDY).text(`${formatStudio(c.startsAt, 'HH:mm')}–${formatStudio(c.endsAt, 'HH:mm')}`, left, y, { width: timeCol });
      doc.font('Helvetica').fontSize(10.5).fillColor(INK).text(names, left + timeCol, y, { width: width - timeCol });
      doc.y = Math.max(doc.y, y + 14) + 3;
    }
    doc.moveDown(0.6);
  }

  // Totals
  const people = opts.classes.reduce((n, c) => n + c.participants.length, 0);
  const hours = Math.round(opts.classes.reduce((n, c) => n + (+c.endsAt - +c.startsAt), 0) / 360_000) / 10;
  roomFor(50);
  doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(0.8).strokeColor(BURGUNDY).stroke();
  doc.moveDown(0.6);
  doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(`Gjithsej: ${opts.classes.length} klasa · ${people} pjesëmarrëse · ${String(hours).replace('.', ',')} orë`, left);
  doc.font('Helvetica').fontSize(8.5).fillColor(SOFT).text(`Nxjerrë më ${formatStudio(new Date(), 'd LLLL yyyy, HH:mm', 'sq')}`);

  doc.end();
  return done;
}
