import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * Reconciles stock quantities with movement history (brief §13). For every stock row the sum of
 * its movements per bucket must equal the row; every variant's totals must equal its rows.
 * Read-only: it reports differences and never corrects them.
 */
@Injectable()
export class InventoryReconciliationService {
  constructor(private readonly dataSource: DataSource) {}

  async report(warehouseId?: string) {
    const params: unknown[] = [];
    let filter = '';
    if (warehouseId) {
      params.push(warehouseId);
      filter = 'WHERE inv.warehouse_id = $1';
    }
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT inv.warehouse_id, w.code AS warehouse_code, inv.variant_id, v.sku,
              inv.stock_qty, inv.reserved_qty, inv.damaged_qty, inv.quarantined_qty, inv.in_transit_qty,
              COALESCE(l.stock, 0) AS l_stock, COALESCE(l.reserved, 0) AS l_reserved, COALESCE(l.damaged, 0) AS l_damaged,
              COALESCE(l.quarantined, 0) AS l_quarantined, COALESCE(l.in_transit, 0) AS l_in_transit
         FROM warehouse_inventory inv
         JOIN warehouses w ON w.id = inv.warehouse_id
         JOIN product_variants v ON v.id = inv.variant_id
         LEFT JOIN (SELECT warehouse_id, variant_id, SUM(delta) stock, SUM(reserved_delta) reserved,
                           SUM(damaged_delta) damaged, SUM(quarantined_delta) quarantined, SUM(in_transit_delta) in_transit
                      FROM inventory_logs WHERE warehouse_id IS NOT NULL GROUP BY 1, 2) l
                ON l.warehouse_id = inv.warehouse_id AND l.variant_id = inv.variant_id
         ${filter}`,
      params,
    );
    const buckets = [
      ['stock', 'stock_qty', 'l_stock'],
      ['reserved', 'reserved_qty', 'l_reserved'],
      ['damaged', 'damaged_qty', 'l_damaged'],
      ['quarantined', 'quarantined_qty', 'l_quarantined'],
      ['inTransit', 'in_transit_qty', 'l_in_transit'],
    ] as const;
    const mismatches = [];
    for (const r of rows) {
      const diffs: Record<string, { held: number; ledger: number }> = {};
      for (const [name, held, ledger] of buckets) {
        if (Number(r[held]) !== Number(r[ledger])) diffs[name] = { held: Number(r[held]), ledger: Number(r[ledger]) };
      }
      if (Object.keys(diffs).length) {
        mismatches.push({ warehouseId: r.warehouse_id, warehouseCode: r.warehouse_code, variantId: r.variant_id, sku: r.sku, diffs });
      }
    }

    const variantMismatches: Array<Record<string, unknown>> = warehouseId
      ? []
      : await this.dataSource.query(
          `SELECT v.id AS variant_id, v.sku, v.stock_quantity, v.reserved_quantity,
                  COALESCE(w.s, 0) AS rows_stock, COALESCE(w.r, 0) AS rows_reserved
             FROM product_variants v
             LEFT JOIN (SELECT variant_id, SUM(stock_qty) s, SUM(reserved_qty) r FROM warehouse_inventory GROUP BY 1) w
                    ON w.variant_id = v.id
            WHERE v.stock_quantity <> COALESCE(w.s, 0) OR v.reserved_quantity <> COALESCE(w.r, 0)
            LIMIT 200`,
        );

    const [{ legacy }] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS legacy FROM inventory_logs WHERE warehouse_id IS NULL`,
    );
    return {
      checkedAt: new Date().toISOString(),
      rowsChecked: rows.length,
      balanced: mismatches.length === 0 && variantMismatches.length === 0,
      mismatches: mismatches.slice(0, 200),
      mismatchCount: mismatches.length,
      variantMismatches: variantMismatches.map((v) => ({
        variantId: v.variant_id,
        sku: v.sku,
        variantStock: Number(v.stock_quantity),
        variantReserved: Number(v.reserved_quantity),
        warehouseStock: Number(v.rows_stock),
        warehouseReserved: Number(v.rows_reserved),
      })),
      /** Movements recorded before stock was tracked per warehouse; not part of the check. */
      legacyMovementsWithoutWarehouse: legacy,
    };
  }
}
