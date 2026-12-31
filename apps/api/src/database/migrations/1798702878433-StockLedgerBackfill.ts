import { MigrationInterface, QueryRunner } from 'typeorm';
import { stateCodeFor } from '../../modules/taxation/gst-states';

/**
 * Phase 4 controlled backfill (runs after 1798702878432, in its own transaction so the new
 * inventory change types are committed):
 *  1. warehouses.state_code from the state name.
 *  2. reserved_delta on existing order movements (it was only written in the reason text).
 *  3. one OPENING_BALANCE movement per stock row for whatever the ledger does not explain, so
 *     that from now on the sum of movements equals each row's quantities. Quantities are not changed.
 * Legacy movements without a warehouse are left as they are.
 */
export class StockLedgerBackfill1798702878433 implements MigrationInterface {
  name = 'StockLedgerBackfill1798702878433';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const warehouses: Array<{ id: string; state: string }> = await queryRunner.query(`SELECT id, state FROM warehouses`);
    for (const w of warehouses) {
      const code = stateCodeFor(w.state);
      if (code) await queryRunner.query(`UPDATE warehouses SET state_code = $1 WHERE id = $2`, [code, w.id]);
    }

    await queryRunner.query(`
      UPDATE inventory_logs SET reserved_delta = (substring(reason from '\\(reserved (\\d+)\\)$'))::int
       WHERE change_type = 'ORDER_RESERVED' AND warehouse_id IS NOT NULL AND reason ~ '\\(reserved \\d+\\)$'`);
    await queryRunner.query(`
      UPDATE inventory_logs SET reserved_delta = -(substring(reason from '\\(released (\\d+)\\)$'))::int
       WHERE change_type = 'ORDER_CANCELLED' AND warehouse_id IS NOT NULL AND reason ~ '\\(released \\d+\\)$'`);
    await queryRunner.query(`
      UPDATE inventory_logs SET reserved_delta = delta
       WHERE change_type = 'ORDER_FULFILLED' AND warehouse_id IS NOT NULL`);

    await queryRunner.query(`
      INSERT INTO inventory_logs (variant_id, warehouse_id, change_type, delta, reserved_delta, damaged_delta,
                                  quarantined_delta, in_transit_delta, previous_stock, new_stock, reason,
                                  reference_type, reference_id)
      SELECT inv.variant_id, inv.warehouse_id, 'OPENING_BALANCE',
             inv.stock_qty - COALESCE(l.d, 0), inv.reserved_qty - COALESCE(l.r, 0), 0, 0, 0,
             COALESCE(l.d, 0), inv.stock_qty,
             'Opening balance: quantities held when per-warehouse movement tracking began',
             'backfill', '1798702878433'
        FROM warehouse_inventory inv
        LEFT JOIN (SELECT warehouse_id, variant_id, SUM(delta) d, SUM(reserved_delta) r
                     FROM inventory_logs WHERE warehouse_id IS NOT NULL GROUP BY 1, 2) l
               ON l.warehouse_id = inv.warehouse_id AND l.variant_id = inv.variant_id
       WHERE inv.stock_qty <> COALESCE(l.d, 0) OR inv.reserved_qty <> COALESCE(l.r, 0)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM inventory_logs WHERE change_type = 'OPENING_BALANCE' AND reference_type = 'backfill' AND reference_id = '1798702878433'`,
    );
    await queryRunner.query(`UPDATE inventory_logs SET reserved_delta = 0 WHERE change_type IN ('ORDER_RESERVED', 'ORDER_CANCELLED', 'ORDER_FULFILLED')`);
    await queryRunner.query(`UPDATE warehouses SET state_code = NULL`);
  }
}
