/**
 * PDF счёта (change add-manual-billing, spec billing «Invoice PDF»). pdfkit + Golos Text из @fontsource/golos-text.
 * Шрифт поставляется подмножествами (latin, cyrillic, cyrillic-ext — в последнем таджикские ӣ ӯ ҳ қ ғ ҷ):
 * строка режется на куски по тому, в каком подмножестве есть глиф, и печатается кусками.
 */
import { readFileSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import type { BillingSnapshot } from '@ayon/db';
import type { PayeeDto } from '@ayon/schema';

interface GlyphFont { hasGlyphForCodePoint(cp: number): boolean }
// fontkit без типов; pdfkit сам использует его же для встраивания шрифтов.
const fontkit: { create(buf: Buffer): GlyphFont } = require('fontkit');

const SUBSETS = ['latin', 'cyrillic', 'cyrillic-ext'] as const;
type Weight = 400 | 600;
interface Face { name: string; buf: Buffer; glyphs: GlyphFont }

const faces = new Map<Weight, Face[]>();
function facesFor(weight: Weight): Face[] {
  let list = faces.get(weight);
  if (!list) {
    list = SUBSETS.map((s) => {
      const buf = readFileSync(require.resolve(`@fontsource/golos-text/files/golos-text-${s}-${weight}-normal.woff`));
      return { name: `golos-${s}-${weight}`, buf, glyphs: fontkit.create(buf) };
    });
    faces.set(weight, list);
  }
  return list;
}

/** «Ҷ» → cyrillic-ext, «A» → latin; символа нет нигде — latin (pdfkit нарисует пустой глиф). */
function runs(text: string, list: Face[]): { face: Face; text: string }[] {
  const out: { face: Face; text: string }[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const last = out[out.length - 1];
    // пробел и знаки, которые есть в текущем подмножестве, не рвут кусок
    const face = last?.face.glyphs.hasGlyphForCodePoint(cp) ? last.face : list.find((f) => f.glyphs.hasGlyphForCodePoint(cp)) ?? list[0]!;
    if (last && last.face === face) last.text += ch;
    else out.push({ face, text: ch });
  }
  return out;
}

export interface InvoicePdfData {
  label: string;
  createdAt: Date;
  dueAt: Date | null;
  status: 'open' | 'paid' | 'void';
  total: number;
  purpose: string;
  payee: PayeeDto;
  billTo: BillingSnapshot;
  lines: { name: string; hostname: string | null; periodMonths: number; price: number }[];
}

const TJ_OFFSET_MS = 5 * 3600 * 1000;
/** Дата по времени Душанбе: 13.12.2026. */
export function tjDate(d: Date): string {
  const t = new Date(d.getTime() + TJ_OFFSET_MS);
  return `${String(t.getUTCDate()).padStart(2, '0')}.${String(t.getUTCMonth() + 1).padStart(2, '0')}.${t.getUTCFullYear()}`;
}

/** 62415 → «624,15 сомони», 150000 → «1 500,00 сомони». */
export function somoni(dirams: number): string {
  const sign = dirams < 0 ? '−' : '';
  const abs = Math.abs(dirams);
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${whole},${String(abs % 100).padStart(2, '0')} сомони`;
}

export function renderInvoicePdf(data: InvoicePdfData): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `Счёт ${data.label}`, Author: data.payee.name } });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  // У подмножеств одно внутреннее имя (GolosText-Regular), а pdfkit при первой загрузке подставляет уже загруженный
  // шрифт с тем же именем. Загружаем каждое подмножество сразу и убираем запись по внутреннему имени —
  // дальше pdfkit находит шрифт по нашему имени (golos-<подмножество>-<вес>).
  const families = (doc as unknown as { _fontFamilies: Record<string, unknown> })._fontFamilies;
  for (const w of [400, 600] as const) {
    for (const f of facesFor(w)) {
      doc.registerFont(f.name, f.buf);
      doc.font(f.name);
      delete families[(doc as unknown as { _font: { name: string } })._font.name];
    }
  }

  /** Абзац с переносом по ширине; options — как у doc.text. */
  const write = (text: string, opts: { size?: number; weight?: Weight; color?: string; x?: number; y?: number; width?: number } = {}) => {
    const parts = runs(text || ' ', facesFor(opts.weight ?? 400));
    doc.fontSize(opts.size ?? 10).fillColor(opts.color ?? '#1d2433');
    parts.forEach((p, i) => {
      doc.font(p.face.name);
      const o = { continued: i < parts.length - 1, width: opts.width, lineBreak: true };
      if (i === 0 && opts.x !== undefined) doc.text(p.text, opts.x, opts.y, o);
      else doc.text(p.text, o);
    });
  };
  /** Одна строка по правому краю: pdfkit выравнивает каждый кусок отдельно, поэтому ширину считаем сами. */
  const writeRight = (text: string, right: number, y: number, opts: { size?: number; weight?: Weight } = {}) => {
    const parts = runs(text, facesFor(opts.weight ?? 400));
    doc.fontSize(opts.size ?? 10).fillColor('#1d2433');
    const widths = parts.map((p) => doc.font(p.face.name).widthOfString(p.text));
    let x = right - widths.reduce((a, b) => a + b, 0);
    parts.forEach((p, i) => {
      doc.font(p.face.name).text(p.text, x, y, { lineBreak: false });
      x += widths[i]!;
    });
  };
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;

  write(`Счёт на оплату ${data.label}`, { size: 18, weight: 600 });
  write(`от ${tjDate(data.createdAt)}${data.dueAt ? ` · оплатить до ${tjDate(data.dueAt)}` : ''}`, { size: 10, color: '#5b6475' });
  if (data.status === 'paid') write('Оплачен', { weight: 600, color: '#1f7a4d' });
  doc.moveDown(1);

  const block = (title: string, rows: [string, string | null][]) => {
    write(title, { size: 11, weight: 600 });
    for (const [k, v] of rows) if (v) write(`${k}: ${v}`);
    doc.moveDown(0.8);
  };
  block('Получатель', [
    ['Наименование', data.payee.name], ['ИНН', data.payee.taxId], ['Адрес', data.payee.address],
    ['Банк', data.payee.bank], ['БИК', data.payee.bankBic], ['Расчётный счёт', data.payee.account],
  ]);
  if (data.payee.sample) {
    write('Реквизиты — образец, по ним не платить.', { weight: 600, color: '#b42318' });
    doc.moveDown(0.8);
  }
  block('Плательщик', [['Наименование', data.billTo.name], ['ИНН', data.billTo.taxId], ['Адрес', data.billTo.legalAddress]]);

  // Позиции: № | Наименование | Срок | Сумма
  const cols = { n: left, name: left + 25, period: left + width - 190 };
  const header = doc.y;
  write('№', { weight: 600, x: cols.n, y: header });
  write('Наименование', { weight: 600, x: cols.name, y: header });
  write('Срок', { weight: 600, x: cols.period, y: header });
  const below = doc.y;
  writeRight('Сумма', left + width, header, { weight: 600 });
  doc.x = left;
  doc.y = below;
  doc.moveTo(left, doc.y + 4).lineTo(left + width, doc.y + 4).strokeColor('#d6dae3').stroke();
  doc.moveDown(0.6);
  data.lines.forEach((l, i) => {
    const y = doc.y;
    write(String(i + 1), { x: cols.n, y });
    write(l.hostname ? `${l.name} · ${l.hostname}` : l.name, { x: cols.name, y, width: cols.period - cols.name - 10 });
    const after = doc.y;
    write(`${l.periodMonths} мес.`, { x: cols.period, y });
    writeRight(somoni(l.price), left + width, y);
    doc.y = after;
    doc.moveDown(0.3);
  });
  doc.moveTo(left, doc.y + 2).lineTo(left + width, doc.y + 2).strokeColor('#d6dae3').stroke();
  doc.moveDown(0.6);
  const totalY = doc.y;
  writeRight(`Итого: ${somoni(data.total)}`, left + width, totalY, { size: 12, weight: 600 });
  doc.x = left;
  doc.y = totalY + 30;

  write('Назначение платежа', { size: 11, weight: 600, x: left, y: doc.y });
  write(data.purpose);
  doc.moveDown(1);
  write('Оплату подтверждает бухгалтер. Подтвердим оплату в течение рабочего дня.', { color: '#5b6475' });

  doc.end();
  return done;
}
