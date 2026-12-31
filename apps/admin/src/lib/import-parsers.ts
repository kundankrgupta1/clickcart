/**
 * FR-CAT-IMPORT: reading import files in the browser. The libraries load only when a file is
 * opened. Files never leave the browser; only the rows read from them are sent to the API, which
 * checks them again.
 *
 * - Excel (.xlsx, .xls) and CSV: SheetJS 0.20.3 from the SheetJS CDN (the npm registry copy,
 *   0.18.5, has known vulnerabilities and is no longer updated there).
 * - PDF: pdf.js reads the text layer. Scanned PDFs (pictures of pages) have no text layer and
 *   cannot be read: there is no OCR.
 */
import type { ImportRow } from '@/lib/api-client';

export const TEMPLATE_COLUMNS = [
  'Product Title',
  'Category',
  'Brand',
  'SKU',
  'Selling Price (GST-inclusive)',
  'MRP',
  'Stock Quantity',
  'HSN/SAC Code',
  'GST Slab',
  'Description',
  'Attributes',
] as const;

type Field = Exclude<keyof ImportRow, 'rowNumber'>;
export const FIELD_OF_COLUMN: Record<(typeof TEMPLATE_COLUMNS)[number], Field> = {
  'Product Title': 'title',
  Category: 'category',
  Brand: 'brand',
  SKU: 'sku',
  'Selling Price (GST-inclusive)': 'sellingPrice',
  MRP: 'mrp',
  'Stock Quantity': 'stockQty',
  'HSN/SAC Code': 'hsnCode',
  'GST Slab': 'gstSlab',
  Description: 'description',
  Attributes: 'attributes',
};

/** Header names people actually use, normalised (lower case, letters and digits only). */
const SYNONYMS: Record<Field, string[]> = {
  title: ['producttitle', 'title', 'productname', 'name', 'itemname', 'item', 'product', 'description of goods', 'particulars'],
  category: ['category', 'categoryname'],
  brand: ['brand', 'brandname', 'make'],
  sku: ['sku', 'skucode', 'itemcode', 'productcode', 'code'],
  sellingPrice: ['sellingpricegstinclusive', 'sellingprice', 'price', 'saleprice', 'rate', 'unitprice', 'rateperunit'],
  mrp: ['mrp', 'maximumretailprice', 'listprice'],
  stockQty: ['stockquantity', 'stock', 'quantity', 'qty', 'openingstock'],
  hsnCode: ['hsnsaccode', 'hsnsac', 'hsn', 'hsncode', 'sac', 'saccode'],
  gstSlab: ['gstslab', 'gst', 'gstrate', 'gstpercent', 'taxrate', 'gstratepercent'],
  description: ['description', 'productdescription', 'details'],
  attributes: ['attributes', 'options', 'variantattributes', 'specifications'],
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const SYN: Array<[Field, string]> = (Object.entries(SYNONYMS) as Array<[Field, string[]]>).flatMap(([f, list]) => list.map((s) => [f, norm(s)] as [Field, string]));

/** Which field a header cell names, or null. Exact names first, then names that start with one. */
export function fieldForHeader(header: string): Field | null {
  const h = norm(header);
  if (!h) return null;
  const exact = SYN.find(([, s]) => s === h);
  if (exact) return exact[0];
  const prefix = SYN.filter(([, s]) => s.length >= 3 && h.startsWith(s)).sort((a, b) => b[1].length - a[1].length)[0];
  return prefix ? prefix[0] : null;
}

export interface SheetResult {
  rows: ImportRow[];
  sheetName: string;
  unknownColumns: string[];
  missingColumns: string[];
}

/** Reads the first sheet whose header row names at least a title and a price. */
export async function readSpreadsheet(file: File): Promise<SheetResult> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false, dense: true });
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    // Blank rows are kept so row numbers match the spreadsheet; the used range may start below row 1.
    const firstRow = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']).s.r + 1 : 1;
    const grid = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: '', blankrows: true });
    // The header row is the first of the first 10 rows that names a title column.
    const headerAt = grid.slice(0, 10).findIndex((r) => r.some((c) => fieldForHeader(String(c)) === 'title'));
    if (headerAt < 0) continue;
    const headers = grid[headerAt].map((c) => String(c));
    const fields = headers.map(fieldForHeader);
    const used = new Set<Field>();
    const map = fields.map((f) => (f && !used.has(f) ? (used.add(f), f) : null));
    if (!used.has('title')) continue;
    const rows: ImportRow[] = [];
    grid.slice(headerAt + 1).forEach((cells, i) => {
      if (!cells.some((c) => String(c).trim())) return;
      const row: ImportRow = { rowNumber: firstRow + headerAt + 1 + i };
      map.forEach((f, col) => {
        if (f) row[f] = String(cells[col] ?? '').trim();
      });
      rows.push(row);
    });
    return {
      rows,
      sheetName,
      unknownColumns: headers.filter((h, i) => h.trim() && !map[i]),
      missingColumns: TEMPLATE_COLUMNS.filter((c) => !used.has(FIELD_OF_COLUMN[c])),
    };
  }
  throw new Error('No sheet has a header row with a "Product Title" column. Download the template to see the expected columns.');
}

/** The template as .xlsx (with an Instructions sheet) or .csv. */
export async function downloadTemplate(kind: 'xlsx' | 'csv', categories: string[]) {
  const XLSX = await import('xlsx');
  const example = ['Cotton Crew-Neck T-Shirt', 'Clothing', 'Acme Wear', 'ACME-TEE-BLK-M', '599', '899', '25', '6109', '5%', '100% cotton, regular fit.', 'Size: M; Colour: Black'];
  const sheet = XLSX.utils.aoa_to_sheet([[...TEMPLATE_COLUMNS], example]);
  sheet['!cols'] = TEMPLATE_COLUMNS.map((c) => ({ wch: Math.max(14, c.length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, 'Products');
  if (kind === 'xlsx') {
    const help = XLSX.utils.aoa_to_sheet([
      ['Column', 'What to enter'],
      ['Product Title', 'Required. Rows with the same Category, Brand and Title become SKUs (variants) of one product.'],
      ['Category', `Required. One of: ${categories.join(', ')}. A subcategory can follow a ">", e.g. "Clothing > Men".`],
      ['Brand', 'Without it the product is saved as a draft.'],
      ['SKU', 'Required and unique: 2-64 letters, digits, dot, dash or underscore.'],
      ['Selling Price (GST-inclusive)', 'Required, in rupees, GST included (e.g. 1299 or 1,299.50).'],
      ['MRP', 'Optional, in rupees; not lower than the selling price.'],
      ['Stock Quantity', 'Whole units, received into the warehouse you choose on the import page. Empty = 0.'],
      ['HSN/SAC Code', '4, 6 or 8 digits. Without it the product is saved as a draft.'],
      ['GST Slab', '0%, 5%, 12%, 18% or 28%. Without it the product is saved as a draft.'],
      ['Description', 'Without it the product is saved as a draft.'],
      ['Attributes', 'Name: value pairs separated by ";", e.g. "Size: M; Colour: Black". Variant options (such as Size) make separate SKUs.'],
    ]);
    help['!cols'] = [{ wch: 30 }, { wch: 110 }];
    XLSX.utils.book_append_sheet(wb, help, 'Instructions');
  }
  XLSX.writeFile(wb, `clickcart-product-import-template.${kind}`, { bookType: kind });
}

// ---------------------------------------------------------------- PDF

/** The parts of a pdf.js text item used here. */
export interface PdfTextItem {
  str?: string;
  transform: number[];
  width: number;
}

/** Pieces of text whose baselines are within 3 points form one line, read left to right. */
export function linesOfPage(page: number, items: PdfTextItem[]): Array<{ page: number; bits: TextBit[] }> {
  const bits: TextBit[] = [];
  for (const item of items) {
    if (typeof item.str !== 'string' || !item.str.trim()) continue;
    bits.push({ str: item.str.trim(), x: item.transform[4], y: item.transform[5], w: item.width });
  }
  bits.sort((a, b) => b.y - a.y || a.x - b.x);
  const out: Array<{ page: number; bits: TextBit[] }> = [];
  let line: TextBit[] = [];
  let y = Number.NaN;
  for (const b of bits) {
    if (line.length && Math.abs(b.y - y) > 3) {
      out.push({ page, bits: line.sort((a, c) => a.x - c.x) });
      line = [];
    }
    if (!line.length) y = b.y;
    line.push(b);
  }
  if (line.length) out.push({ page, bits: line.sort((a, c) => a.x - c.x) });
  return out;
}

export interface TextBit {
  str: string;
  x: number;
  y: number;
  w: number;
}

/** Lines of text on each page, top to bottom, with the x position of each piece. */
async function pdfLines(file: File): Promise<Array<{ page: number; bits: TextBit[] }>> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, enableXfa: false }).promise;
  const out: Array<{ page: number; bits: TextBit[] }> = [];
  for (let p = 1; p <= Math.min(doc.numPages, 50); p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    out.push(...linesOfPage(p, content.items as PdfTextItem[]));
  }
  await doc.destroy();
  return out;
}

const PDF_FIELDS: Field[] = ['title', 'hsnCode', 'sellingPrice', 'gstSlab', 'stockQty', 'sku', 'mrp'];
const money = /^(?:₹|rs\.?)?\s*\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?$|^\d+(?:\.\d{1,2})?$/i;

/**
 * Rows from a supplier invoice or price list. A header line naming the columns (Name/Description,
 * HSN, Rate/Price, GST %, Qty) sets where each column sits; each later line with a name and a
 * price becomes a row. Without a header, a line is guessed: HSN = a 4/6/8-digit number, GST = a
 * slab followed by %, price = the last amount, quantity = a small whole number. Every row is for
 * review: nothing is imported until the admin confirms.
 */
export async function readPdf(file: File): Promise<{ rows: ImportRow[]; lines: number; headerFound: boolean }> {
  return rowsFromLines(await pdfLines(file));
}

/** Import rows from the text lines of a PDF (see readPdf). */
export function rowsFromLines(lines: Array<{ page: number; bits: TextBit[] }>): { rows: ImportRow[]; lines: number; headerFound: boolean } {
  if (!lines.length) throw new Error('This PDF has no readable text (it may be a scan). Scanned PDFs cannot be read; type the rows in or use a spreadsheet.');

  // Every heading is a column; headings that are not import fields (Amount, Disc.) catch their values.
  let columns: Array<{ field: Field | null; x: number }> | null = null;
  const rows: ImportRow[] = [];
  let n = 0;
  for (const { bits } of lines) {
    const header = bits.map((b) => ({ field: pdfFieldForHeader(b.str), x: b.x + b.w / 2 }));
    const known = header.filter((h) => h.field !== null);
    if (known.length >= 3 && known.some((h) => h.field === 'title') && !bits.some((b) => money.test(b.str.replace(/\s/g, '')) && /\./.test(b.str))) {
      columns = header.map((h, i) => (h.field && header.findIndex((o) => o.field === h.field) !== i ? { ...h, field: null } : h));
      continue;
    }
    n++;
    const row = columns ? byColumns(bits, columns) : guess(bits);
    if (!row?.title || !row.sellingPrice) continue;
    if (/^(total|sub ?total|grand total|amount in words|tax amount|cgst|sgst|igst)\b/i.test(row.title)) continue;
    rows.push({ rowNumber: rows.length + 1, ...row });
  }
  return { rows, lines: n, headerFound: columns !== null };
}

function pdfFieldForHeader(s: string): Field | null {
  const h = norm(s);
  if (/^(sl|sno|srno|slno|no)$/.test(h)) return null;
  if (/^(gst|igst|taxrate|gstrate|gst%|gstpercent)/.test(h) || h === 'rate%' || s.trim() === 'GST %') return 'gstSlab';
  if (/^(hsn|sac)/.test(h)) return 'hsnCode';
  if (/^(qty|quantity)/.test(h)) return 'stockQty';
  if (/^(rate|price|unitprice|mrp)/.test(h)) return h.startsWith('mrp') ? 'mrp' : 'sellingPrice';
  if (/^(description|item|product|particulars|name|goods)/.test(h)) return 'title';
  if (/^(sku|code|itemcode)$/.test(h)) return 'sku';
  return null;
}

function byColumns(bits: TextBit[], columns: Array<{ field: Field | null; x: number }>): Partial<ImportRow> | null {
  const cells: Partial<Record<Field, string[]>> = {};
  for (const b of bits) {
    const mid = b.x + b.w / 2;
    const field = columns.reduce((best, c) => (Math.abs(c.x - mid) < Math.abs(best.x - mid) ? c : best)).field;
    if (field) (cells[field] ??= []).push(b.str);
  }
  const get = (f: Field) => (cells[f] ?? []).join(' ').trim();
  const out: Partial<ImportRow> = {};
  for (const f of PDF_FIELDS) {
    const v = get(f);
    if (v) out[f] = v;
  }
  if (out.gstSlab) out.gstSlab = slabOf(out.gstSlab) ?? out.gstSlab;
  if (out.sellingPrice && !money.test(out.sellingPrice.replace(/\s/g, ''))) return null;
  return out;
}

function guess(bits: TextBit[]): Partial<ImportRow> | null {
  const tokens = bits.flatMap((b) => b.str.split(/\s{2,}/)).map((t) => t.trim()).filter(Boolean);
  const out: Partial<ImportRow> = {};
  const words: string[] = [];
  const amounts: string[] = [];
  for (const t of tokens) {
    const compact = t.replace(/\s/g, '');
    if (!out.gstSlab && /^\d{1,2}(\.0+)?%$/.test(compact) && slabOf(compact)) out.gstSlab = slabOf(compact)!;
    else if (!out.hsnCode && /^(\d{4}|\d{6}|\d{8})$/.test(compact)) out.hsnCode = compact;
    else if (money.test(compact)) amounts.push(compact);
    else if (/[a-z]{3,}/i.test(t)) words.push(t);
  }
  if (!words.length || !amounts.length) return null;
  out.title = words.join(' ');
  // Price lists: name … price. Invoices: name … qty … rate … amount → take the rate (second to last).
  const ints = amounts.filter((a) => /^\d{1,4}$/.test(a) && Number(a) < 10000);
  if (amounts.length >= 3 && ints.length) {
    out.stockQty = ints[0];
    out.sellingPrice = amounts[amounts.length - 2];
  } else {
    out.sellingPrice = amounts[amounts.length - 1];
  }
  return out;
}

function slabOf(s: string): string | null {
  const m = /(\d{1,2})(?:\.0+)?\s*%/.exec(s);
  return m && [0, 5, 12, 18, 28].includes(Number(m[1])) ? `${Number(m[1])}%` : null;
}

/** A SKU suggestion from a product name, e.g. "Steel Water Bottle 1L" → "STEEL-WATER-BOTT-01". */
export function suggestSku(title: string, index: number, taken: Set<string>): string {
  const base = title.toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 3).map((w) => w.slice(0, 5)).join('-') || 'ITEM';
  let n = index;
  let sku = `${base}-${String(n).padStart(2, '0')}`;
  while (taken.has(sku)) sku = `${base}-${String(++n).padStart(2, '0')}`;
  taken.add(sku);
  return sku;
}
