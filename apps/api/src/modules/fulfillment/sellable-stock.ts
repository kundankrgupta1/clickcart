import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { from, Observable, switchMap } from 'rxjs';
import { DISPATCHABLE_WAREHOUSE_SQL } from '../invoicing/dispatch-eligibility';

/**
 * Owner decision 2027-01-01: shoppers can buy only what a warehouse able to dispatch (one with a
 * GST registration) holds. product_variants.stock_quantity / reserved_quantity stay the totals of
 * all warehouses (used by admin screens); storefront answers count only dispatchable warehouses.
 */
export async function sellableByVariant(m: EntityManager, variantIds: string[]): Promise<Map<string, { stock: number; reserved: number }>> {
  const out = new Map<string, { stock: number; reserved: number }>();
  if (!variantIds.length) return out;
  const rows: { variant_id: string; stock: string; reserved: string }[] = await m.query(
    `SELECT wi.variant_id, SUM(wi.stock_qty) AS stock, SUM(wi.reserved_qty) AS reserved
       FROM warehouse_inventory wi JOIN warehouses w ON w.id = wi.warehouse_id
      WHERE wi.variant_id = ANY($1::uuid[]) AND ${DISPATCHABLE_WAREHOUSE_SQL('w')}
      GROUP BY wi.variant_id`,
    [variantIds],
  );
  for (const r of rows) out.set(r.variant_id, { stock: Number(r.stock), reserved: Number(r.reserved) });
  return out;
}

/** SQL for the storefront "in stock" filter on a `products` alias. */
export const SELLABLE_PRODUCT_SQL = (p = 'product') =>
  `EXISTS (SELECT 1 FROM product_variants pv JOIN warehouse_inventory wi ON wi.variant_id = pv.id JOIN warehouses w ON w.id = wi.warehouse_id
    WHERE pv.product_id = ${p}.id AND pv.is_active = TRUE AND wi.stock_qty > wi.reserved_qty AND ${DISPATCHABLE_WAREHOUSE_SQL('w')})`;

type VariantLike = { id: string; sku: string; stockQuantity: number; reservedQuantity: number };
const isVariant = (v: unknown): v is VariantLike =>
  !!v && typeof v === 'object' && typeof (v as VariantLike).id === 'string' && typeof (v as VariantLike).sku === 'string' &&
  typeof (v as VariantLike).stockQuantity === 'number' && typeof (v as VariantLike).reservedQuantity === 'number';

function collect(node: unknown, found: VariantLike[], seen: Set<unknown>, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 12 || seen.has(node)) return;
  seen.add(node);
  if (node instanceof Date || Buffer.isBuffer(node)) return;
  if (isVariant(node)) found.push(node);
  for (const v of Array.isArray(node) ? node : Object.values(node)) collect(v, found, seen, depth + 1);
}

/**
 * Rewrites stockQuantity / reservedQuantity of every product variant in a storefront response to
 * the dispatchable-warehouse figures. Applied to public catalogue, cart and wishlist routes.
 */
@Injectable()
export class SellableStockInterceptor implements NestInterceptor {
  constructor(private readonly dataSource: DataSource) {}

  intercept(_ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      switchMap((body) =>
        from(
          (async () => {
            const found: VariantLike[] = [];
            collect(body, found, new Set());
            if (!found.length) return body;
            const stock = await sellableByVariant(this.dataSource.manager, [...new Set(found.map((v) => v.id))]);
            for (const v of found) {
              const s = stock.get(v.id);
              v.stockQuantity = s?.stock ?? 0;
              v.reservedQuantity = s?.reserved ?? 0;
            }
            return body;
          })(),
        ),
      ),
    );
  }
}
