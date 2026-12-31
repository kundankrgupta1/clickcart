import { BadRequestException } from '@nestjs/common';
import { CategoryAttributeField } from '../../database/entities/enums';
import {
  checkAttributeDefinitions,
  checkProductPrice,
  checkSpecifications,
  checkVariants,
  combinationKey,
  effectiveMrpCents,
  generateCombinations,
  isFilterable,
} from './catalogue-rules';
import { listingAttributes, parseFilters } from './catalogue-filters';

const size: CategoryAttributeField = { key: 'size', label: 'Size', type: 'select', options: ['S', 'M', 'L'], variantAxis: true };
const colour: CategoryAttributeField = { key: 'colour', label: 'Colour', type: 'select', options: ['Red', 'Blue'], variantAxis: true };
const fabric: CategoryAttributeField = { key: 'fabric', label: 'Fabric', type: 'select', options: ['Cotton', 'Silk'], required: true };
const length: CategoryAttributeField = { key: 'length', label: 'Length', type: 'measurement', unit: 'cm' };

describe('catalogue rules: attribute definitions', () => {
  it('accepts valid definitions', () => {
    expect(checkAttributeDefinitions([size, colour, fabric, length])).toEqual([]);
  });

  it('rejects bad keys, duplicate keys, missing options, unit and non-select axes', () => {
    const p = checkAttributeDefinitions([
      { key: 'Bad Key', label: 'X', type: 'text' },
      { ...fabric },
      { ...fabric },
      { key: 'kind', label: 'Kind', type: 'select' },
      { key: 'depth', label: 'Depth', type: 'measurement' },
      { key: 'ram', label: 'RAM', type: 'number', variantAxis: true },
      { key: 'opt', label: 'Opt', type: 'select', options: ['A', 'a'] },
    ] as CategoryAttributeField[]);
    expect(p.join('\n')).toMatch(/key must start/);
    expect(p.join('\n')).toMatch(/"fabric" is used twice/);
    expect(p.join('\n')).toMatch(/list the allowed values/);
    expect(p.join('\n')).toMatch(/needs a unit/);
    expect(p.join('\n')).toMatch(/only single-select/);
    expect(p.join('\n')).toMatch(/must be unique/);
  });

  it('decides filterable defaults and respects explicit settings and inactive fields', () => {
    expect(isFilterable(fabric)).toBe(true);
    expect(isFilterable(length)).toBe(false);
    expect(isFilterable({ ...length, filterable: true })).toBe(true);
    expect(isFilterable({ ...fabric, filterable: false })).toBe(false);
    expect(isFilterable({ ...fabric, active: false })).toBe(false);
  });
});

describe('catalogue rules: specifications', () => {
  it('checks required, select, number and ignores variant axes and inactive fields', () => {
    const fields = [size, fabric, length, { ...fabric, key: 'old', label: 'Old', active: false }];
    expect(checkSpecifications(fields, { fabric: 'Cotton', length: '72.5' })).toEqual([]);
    expect(checkSpecifications(fields, {})).toEqual(['Fabric is required']);
    expect(checkSpecifications(fields, { fabric: 'Wool', length: 'long' })).toEqual([
      'Fabric must be one of: Cotton, Silk',
      'Length must be a number (in cm)',
    ]);
  });

  it('allows keys the schema does not know', () => {
    expect(checkSpecifications([fabric], { fabric: 'Silk', legacyNote: 'kept' })).toEqual([]);
  });
});

describe('catalogue rules: variants and MRP', () => {
  const ok = { sku: 'TEE-RED-S', attributes: { size: 'S', colour: 'Red' }, priceCents: 49900, mrpCents: 59900 };

  it('accepts a valid set', () => {
    expect(checkVariants([size, colour], [ok, { ...ok, sku: 'TEE-RED-M', attributes: { colour: 'Red', size: 'M' } }])).toEqual([]);
  });

  it('requires at least one variant', () => {
    expect(checkVariants([size], [])).toEqual(['At least one variant (SKU) is required']);
  });

  it('finds duplicate SKUs, duplicate combinations (any key order), bad values and prices', () => {
    const p = checkVariants(
      [size, colour],
      [
        ok,
        { ...ok, sku: 'tee-red-s', attributes: { colour: 'Red', size: 'S' } },
        { sku: 'TEE-X', attributes: { size: 'XXL' }, priceCents: 0 },
        { sku: 'TEE-Y', attributes: { size: 'L', colour: 'Blue' }, priceCents: 70000, mrpCents: 60000 },
      ],
    );
    const all = p.join('\n');
    expect(all).toMatch(/SKU TEE-RED-S is used twice/);
    expect(all).toMatch(/same options as TEE-RED-S/);
    expect(all).toMatch(/Size "XXL" is not an allowed value/);
    expect(all).toMatch(/choose a Colour/);
    expect(all).toMatch(/selling price must be more than zero/);
    expect(all).toMatch(/cannot be higher than its MRP/);
  });

  it('finds duplicate and malformed barcodes', () => {
    const p = checkVariants([size], [
      { sku: 'A1', attributes: { size: 'S' }, priceCents: 100, barcode: '8901234567890' },
      { sku: 'A2', attributes: { size: 'M' }, priceCents: 100, barcode: '8901234567890' },
      { sku: 'A3', attributes: { size: 'L' }, priceCents: 100, barcode: 'x!' },
    ]);
    expect(p).toEqual(['A2: barcode 8901234567890 is also used by A1', 'A3: barcode must be 4-64 letters or digits']);
  });

  it('combination keys ignore attribute order', () => {
    expect(combinationKey({ a: '1', b: '2' })).toBe(combinationKey({ b: '2', a: '1' }));
  });

  it('effective MRP: own MRP, else product MRP only when not below the price', () => {
    expect(effectiveMrpCents({ priceCents: 100, mrpCents: 150 }, 120)).toBe(150);
    expect(effectiveMrpCents({ priceCents: 100 }, 120)).toBe(120);
    expect(effectiveMrpCents({ priceCents: 130 }, 120)).toBeNull();
    expect(effectiveMrpCents({ priceCents: 100 }, null)).toBeNull();
  });

  it('product price checks', () => {
    expect(checkProductPrice(100, 150)).toEqual([]);
    expect(checkProductPrice(0, null)).toEqual(['Selling price must be more than zero']);
    expect(checkProductPrice(200, 150)).toEqual(['MRP cannot be lower than the selling price']);
  });
});

describe('catalogue rules: combination generator', () => {
  it('builds the cartesian product, marks existing ones and keeps SKUs unique', () => {
    const { combinations, problems } = generateCombinations(
      [size, colour],
      { size: ['S', 'M'], colour: ['Red', 'Blue'] },
      [
        { sku: 'TEE-OLD', attributes: { colour: 'Red', size: 'S' } },
        { sku: 'TEE-M-BLUE', attributes: { size: 'L', colour: 'Red' } },
      ],
      'tee',
    );
    expect(problems).toEqual([]);
    expect(combinations).toHaveLength(4);
    expect(combinations[0]).toEqual({ attributes: { size: 'S', colour: 'Red' }, sku: 'TEE-OLD', exists: true });
    expect(combinations.filter((c) => !c.exists).map((c) => c.sku)).toEqual(['TEE-S-BLUE', 'TEE-M-RED', 'TEE-M-BLUE-2']);
  });

  it('reports missing values, disallowed values and no axes', () => {
    expect(generateCombinations([size, colour], { size: ['XXL'] }, [], 'T').problems).toEqual([
      'Size: XXL not allowed',
      'Choose at least one Colour',
    ]);
    expect(generateCombinations([fabric], {}, [], 'T').problems[0]).toMatch(/no variant options/);
  });

  it('refuses more than 200 combinations', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => `V${i}`);
    const a = { key: 'a', label: 'A', type: 'select', variantAxis: true } as CategoryAttributeField;
    const b = { ...a, key: 'b', label: 'B' };
    const r = generateCombinations([a, b], { a: many(15), b: many(15) }, [], 'X');
    expect(r.combinations).toEqual([]);
    expect(r.problems[0]).toMatch(/225 combinations/);
  });
});

describe('catalogue filters: parsing and listing attributes', () => {
  it('parses lists and ranges, drops empties', () => {
    expect(parseFilters(undefined)).toEqual({});
    expect(parseFilters('{"fabric":["Cotton",""],"screen":{"min":"40","max":55},"empty":[],"none":{}}')).toEqual({
      fabric: ['Cotton'],
      screen: { min: 40, max: 55 },
    });
  });

  it('rejects malformed input', () => {
    expect(() => parseFilters('not json')).toThrow(BadRequestException);
    expect(() => parseFilters('[1]')).toThrow(BadRequestException);
    expect(() => parseFilters('{"a":"x"}')).toThrow(BadRequestException);
    expect(() => parseFilters('{"a":{"min":"abc"}}')).toThrow(BadRequestException);
  });

  it('uses the subcategory schema, or the category merged with its subcategories', () => {
    const sub1 = { attributeSchema: [fabric, size] } as any;
    const sub2 = { attributeSchema: [colour, { ...fabric, label: 'Other fabric' }] } as any;
    const cat = { attributeSchema: [length], subcategories: [sub1, sub2] } as any;
    expect(listingAttributes(cat, sub1).map((f) => f.key)).toEqual(['fabric', 'size']);
    expect(listingAttributes(cat, null).map((f) => f.label)).toEqual(['Fabric', 'Size', 'Colour']);
    expect(listingAttributes(cat, { attributeSchema: [] } as any)).toEqual([]);
  });
});
