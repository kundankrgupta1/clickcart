import { CategoryRef, parseAttributes, parseGstSlab, parseHsn, parseQty, parseRupees, planImport, RawImportRow, resolveCategory, shortDescriptionOf } from './import-rules';

const clothing: CategoryRef = {
  id: 'c-cloth',
  name: 'Clothing',
  slug: 'clothing',
  enabled: true,
  attributeSchema: [
    { key: 'size', label: 'Size', type: 'select', options: ['S', 'M', 'L'], required: true, variantAxis: true },
    { key: 'material', label: 'Material', type: 'text', required: true },
  ],
  subcategories: [{ id: 's-men', name: 'Men', slug: 'men', attributeSchema: [] }],
};
const books: CategoryRef = { id: 'c-books', name: 'Books', slug: 'books', enabled: true, attributeSchema: [], subcategories: [] };
const toys: CategoryRef = { id: 'c-toys', name: 'Toys', slug: 'toys', enabled: false, attributeSchema: [], subcategories: [] };
const cats = [clothing, books, toys];

const row = (n: number, over: Partial<RawImportRow> = {}): RawImportRow => ({
  rowNumber: n,
  title: 'Cotton Tee',
  category: 'Clothing',
  brand: 'Acme',
  sku: `TEE-${n}`,
  sellingPrice: '599',
  mrp: '899',
  stockQty: '10',
  hsnCode: '6109',
  gstSlab: '5%',
  description: 'Soft cotton tee. Regular fit.',
  attributes: `Size: ${['S', 'M', 'L'][n % 3]}; Material: Cotton`,
  ...over,
});
const opts = { warehouseChosen: true, publishComplete: true };

describe('Import cell parsing', () => {
  it('reads rupees, slabs, HSN/SAC codes, quantities and attributes', () => {
    expect(parseRupees('₹1,299.50')).toBe(129950);
    expect(parseRupees('Rs. 99')).toBe(9900);
    expect(parseRupees('')).toBeNull();
    expect(parseRupees('12.345')).toBe('invalid');
    expect(parseGstSlab('18%')).toBe(1800);
    expect(parseGstSlab('0')).toBe(0);
    expect(parseGstSlab('12 %')).toBe(1200);
    expect(parseGstSlab('40')).toBe('invalid');
    expect(parseGstSlab('0.18')).toBe(1800);
    expect(parseGstSlab('.05')).toBe(500);
    expect(parseGstSlab('0.07')).toBe('invalid');
    expect(parseGstSlab('7.5')).toBe('invalid');
    expect(parseHsn('6109')).toBe('6109');
    expect(parseHsn('9983 11')).toBe('998311');
    expect(parseHsn('610')).toBe('invalid');
    expect(parseQty('')).toBe(0);
    expect(parseQty('-2')).toBe('invalid');
    expect(parseAttributes('Size: M; Colour=Black | Fit: Slim')).toEqual([['Size', 'M'], ['Colour', 'Black'], ['Fit', 'Slim']]);
    expect(parseAttributes('just text')).toBe('invalid');
  });

  it('finds categories and subcategories by name or slug, ignoring case and "&"', () => {
    expect(resolveCategory('clothing > MEN', cats)).toMatchObject({ category: { id: 'c-cloth' }, subcategory: { id: 's-men' } });
    expect(resolveCategory('Home and Decor', [{ ...books, id: 'h', name: 'Home & Decor', slug: 'home-decor' }])).toMatchObject({ category: { id: 'h' } });
    expect(resolveCategory('Garden', cats)).toHaveProperty('error');
  });

  it('keeps short descriptions short', () => {
    expect(shortDescriptionOf('First. Second.', 'T')).toBe('First.');
    expect(shortDescriptionOf('', 'Title only')).toBe('Title only');
    expect(shortDescriptionOf('x'.repeat(300), 'T').length).toBe(158);
  });
});

describe('Import plan', () => {
  it('groups rows with the same category, brand and title into one product with several SKUs', () => {
    const plan = planImport([row(1), row(2), row(3)], cats, new Set(), opts);
    expect(plan.summary).toMatchObject({ rows: 3, validRows: 3, errorRows: 0, products: 1, active: 1, drafts: 0, units: 30 });
    expect(plan.products[0]).toMatchObject({ status: 'ACTIVE', gstRateBps: 500, hsnCode: '6109', basePriceCents: 59900, compareAtCents: 89900 });
    expect(plan.products[0].rows.map((r) => r.variantAttributes.size)).toEqual(['M', 'L', 'S']);
    expect(plan.products[0].specifications).toEqual({ material: 'Cotton' });
  });

  it('skips a bad row without blocking the good ones, and says why', () => {
    const plan = planImport(
      [row(1), row(2, { sellingPrice: 'abc' }), row(3, { category: 'Garden' }), row(4, { sku: '' }), row(5, { gstSlab: '40%' }), row(6, { title: 'Book', category: 'Books', attributes: '' })],
      cats,
      new Set(),
      opts,
    );
    expect(plan.summary).toMatchObject({ validRows: 2, errorRows: 4, products: 2 });
    const errs = Object.fromEntries(plan.rows.map((r) => [r.rowNumber, r.errors.join(' | ')]));
    expect(errs[2]).toMatch(/Selling Price "abc"/);
    expect(errs[3]).toMatch(/Category "Garden" was not found/);
    expect(errs[4]).toMatch(/SKU is required/);
    expect(errs[5]).toMatch(/GST Slab "40%" must be one of 0%, 5%, 12%, 18%, 28%/);
  });

  it('rejects SKUs already in the catalogue or repeated in the file', () => {
    const plan = planImport([row(1), row(2, { sku: 'TEE-1' }), row(3, { sku: 'old-sku' })], cats, new Set(['OLD-SKU']), opts);
    expect(plan.rows[1].errors[0]).toMatch(/also on row 1/);
    expect(plan.rows[2].errors[0]).toMatch(/already exists in the catalogue/);
  });

  it('makes incomplete products drafts instead of rejecting them', () => {
    const plan = planImport([row(1, { brand: '', gstSlab: '', hsnCode: '', description: '', attributes: 'Size: XXL' })], cats, new Set(), opts);
    expect(plan.summary).toMatchObject({ validRows: 1, drafts: 1, active: 0 });
    const reasons = plan.products[0].draftReasons.join(' | ');
    expect(reasons).toMatch(/No brand/);
    expect(reasons).toMatch(/No GST slab/);
    expect(reasons).toMatch(/No HSN\/SAC code/);
    expect(reasons).toMatch(/No description/);
    expect(reasons).toMatch(/Material is required/);
    expect(reasons).toMatch(/"XXL" is not an allowed value/);
    expect(plan.rows[0].warnings.join()).toMatch(/Saved as a draft/);
  });

  it('can import everything as drafts', () => {
    expect(planImport([row(1)], cats, new Set(), { ...opts, publishComplete: false }).products[0]).toMatchObject({ status: 'DRAFT', draftReasons: ['Import chosen as draft'] });
  });

  it('needs a warehouse when a row has stock, and rejects switched-off verticals', () => {
    expect(planImport([row(1)], cats, new Set(), { ...opts, warehouseChosen: false }).rows[0].errors).toContain('Choose the warehouse that receives the stock');
    expect(planImport([row(1, { stockQty: '0' })], cats, new Set(), { ...opts, warehouseChosen: false }).summary.validRows).toBe(1);
    expect(planImport([row(1, { category: 'Toys' })], cats, new Set(), opts).rows[0].errors[0]).toMatch(/switched off/);
  });

  it('keeps one GST slab and HSN per product and one SKU per option combination', () => {
    const plan = planImport([row(1), row(2, { gstSlab: '18' }), row(4, { sku: 'TEE-X' })], cats, new Set(), opts);
    expect(plan.rows[1].errors[0]).toMatch(/GST Slab differs/);
    // row 4 has Size M, like row 1
    expect(plan.rows[2].errors[0]).toMatch(/Same options as row 1/);
    expect(plan.products[0].rows).toHaveLength(1);
  });

  it('rejects an MRP below the selling price', () => {
    expect(planImport([row(1, { mrp: '500' })], cats, new Set(), opts).rows[0].errors).toContain('MRP cannot be lower than the Selling Price');
  });
});
