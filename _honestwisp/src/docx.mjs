// Plan blocks -> an editable Word document.
import { AlignmentType, BorderStyle, Document, Footer, HeadingLevel, LevelFormat, Packer, PageNumber, Paragraph,
  ShadingType, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType } from 'docx';

const W = 9360; // US Letter, 1 inch margins, in twips
const line = { style: BorderStyle.SINGLE, size: 4, color: 'A8A8A8' };
const borders = { top: line, bottom: line, left: line, right: line };
const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const run = (text, o = {}) => new TextRun({ text: String(text), ...o });
const para = (text, o = {}) => new Paragraph({ children: [run(text)], spacing: { after: 140, line: 276 }, ...o });

function table(head, rows, pct) {
  const w = pct.map(x => Math.round(W * x / 100));
  w[w.length - 1] += W - w.reduce((s, x) => s + x, 0);
  const cell = (t, i, isHead) => new TableCell({
    width: { size: w[i], type: WidthType.DXA }, borders, verticalAlign: VerticalAlign.CENTER,
    margins: { top: 55, bottom: 55, left: 100, right: 100 },
    shading: isHead ? { type: ShadingType.CLEAR, color: 'auto', fill: 'E9E9E6' } : undefined,
    children: [new Paragraph({ children: [run(t || '', { size: 19, bold: isHead })] })],
  });
  return [new Table({
    width: { size: W, type: WidthType.DXA }, columnWidths: w,
    rows: [new TableRow({ tableHeader: true, cantSplit: true, children: head.map((t, i) => cell(t, i, true)) }),
      ...rows.map(r => new TableRow({ cantSplit: true, height: { value: 350, rule: 'atLeast' }, children: r.map((t, i) => cell(t, i, false)) }))],
  }), new Paragraph({ children: [], spacing: { before: 0, after: 0, line: 160, lineRule: 'exact' } })];
}

const render = {
  cover: b => [
    new Paragraph({ children: [run(b.firm, { size: 32, bold: true })], spacing: { before: 2600, after: b.dba ? 40 : 240 } }),
    ...(b.dba ? [new Paragraph({ children: [run(`Doing business as ${b.dba}`, { size: 24 })], spacing: { after: 240 } })] : []),
    new Paragraph({ children: [run(b.title, { size: 60, bold: true })], spacing: { after: 300 }, heading: HeadingLevel.TITLE }),
    ...b.lines.map(l => new Paragraph({ children: [run(l, { size: 22 })], spacing: { after: 20 } })),
    new Paragraph({ children: [], spacing: { after: 500 } }),
    factTable(b.facts),
  ],
  h1: b => [new Paragraph({ children: [run(b.text)], heading: HeadingLevel.HEADING_1, pageBreakBefore: b.brk, keepNext: true })],
  h2: b => [new Paragraph({ children: [run(b.text)], heading: HeadingLevel.HEADING_2, keepNext: true })],
  p: b => [para(b.text)],
  ul: b => b.items.map(t => para(t, { numbering: { reference: 'dots', level: 0 }, spacing: { after: 70, line: 264 } })),
  ol: (b, ctx) => { const instance = ++ctx.lists; return b.items.map(t => para(t, { numbering: { reference: 'nums', level: 0, instance }, spacing: { after: 50, line: 246 } })); },
  table: b => table(b.head, b.rows, b.widths),
  control: b => [new Paragraph({ children: [run(`${b.status}. `, { bold: true }), run(b.text), run(`  [${b.cite}]`, { color: '666666', size: 18 })], spacing: { after: 130, line: 276 } })],
  open: b => [
    new Paragraph({ children: [run(`${b.n}. ${b.title}`, { bold: true })], spacing: { before: 200, after: 50 }, keepNext: true }),
    new Paragraph({ children: [run(`Due ${b.due}. ${b.status}. Owner: ${b.owner}. [${b.cite}]`, { size: 20 })], spacing: { after: 50 }, keepNext: true }),
    para(b.fix, { spacing: { after: 50, line: 264 }, keepNext: true }),
    para('Finished on: ____________________   Initials: __________', { spacing: { after: 120 } }),
  ],
  sign: b => b.rows.flatMap(n => [
    new Paragraph({ children: [run('_______________________________________      ____________________')], spacing: { before: 520, after: 30 }, keepNext: true }),
    new Paragraph({ children: [run(`${n}`), new TextRun({ children: ['\t', 'Date'] })], tabStops: [{ type: 'left', position: 5900 }], spacing: { after: 160 } }),
  ]),
  note: b => [new Paragraph({ children: [run(b.text, { size: 18, color: '555555' })], spacing: { before: 200 } })],
};

function factTable(facts) {
  const rule = { style: BorderStyle.SINGLE, size: 6, color: '111111' };
  const edge = { top: rule, bottom: rule, left: none, right: none };
  const cell = (t, w, bold) => new TableCell({ width: { size: w, type: WidthType.DXA }, borders: edge, margins: { top: 100, bottom: 100, left: 40, right: 40 }, children: [new Paragraph({ children: [run(t, { bold, size: 22 })] })] });
  return new Table({ width: { size: W, type: WidthType.DXA }, columnWidths: [3400, 5960], rows: facts.map(([k, v]) => new TableRow({ children: [cell(k, 3400, false), cell(v, 5960, true)] })) });
}

export function toDocument(blocks) {
  const ctx = { lists: 0 };
  const firm = blocks.find(b => b.t === 'cover')?.firm ?? '';
  const heading = (size, before, after) => ({ run: { size, bold: true, font: 'Arial', color: '111111' }, paragraph: { spacing: { before, after } } });
  return new Document({
    title: 'Written Information Security Plan', creator: firm, description: '',
    styles: { default: { document: { run: { font: 'Arial', size: 21 } }, title: heading(60, 0, 300), heading1: heading(32, 380, 160), heading2: heading(24, 260, 100) } },
    numbering: { config: [
      { reference: 'dots', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 460, hanging: 260 } } } }] },
      { reference: 'nums', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 520, hanging: 400 } } } }] },
    ] },
    sections: [{
      properties: { titlePage: true, page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, right: 1440, bottom: 1300, left: 1440 } } },
      footers: {
        first: new Footer({ children: [new Paragraph({ children: [run('Confidential. Do not send to anyone outside the firm unless they need it.', { size: 17, color: '555555' })] })] }),
        default: new Footer({ children: [new Paragraph({ tabStops: [{ type: 'right', position: W }], children: [run(`${firm}: Written Information Security Plan. Confidential.`, { size: 17, color: '555555' }), new TextRun({ children: ['\t', PageNumber.CURRENT], size: 17, color: '555555' })] })] }),
      },
      children: blocks.flatMap(b => render[b.t](b, ctx)),
    }],
  });
}

export const toBlob = blocks => Packer.toBlob(toDocument(blocks));
export const toBuffer = blocks => Packer.toBuffer(toDocument(blocks));
