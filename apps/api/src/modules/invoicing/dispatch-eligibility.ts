import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

/**
 * Owner decision 2027-01-01 (Option A): a warehouse can dispatch, and so sell, only while it is
 * active and linked to an ACTIVE regular (or casual) GST registration, because every parcel needs
 * a tax invoice under that GSTIN. Checkout reserves stock only in such warehouses, and the
 * storefront counts only their stock.
 *
 * SQL condition on a `warehouses` alias `w`.
 */
export const DISPATCHABLE_WAREHOUSE_SQL = (w = 'w') =>
  `(${w}.is_active = TRUE AND EXISTS (SELECT 1 FROM gst_registrations gr WHERE gr.id = ${w}.gst_registration_id ` +
  `AND gr.status = 'ACTIVE' AND gr.registration_type IN ('REGULAR','CASUAL_TAXABLE')))`;

export async function dispatchableWarehouseIds(m: EntityManager): Promise<Set<string>> {
  const rows: { id: string }[] = await m.query(`SELECT w.id FROM warehouses w WHERE ${DISPATCHABLE_WAREHOUSE_SQL('w')}`);
  return new Set(rows.map((r) => r.id));
}

/** Throws 400 with the reason when parcels cannot leave this warehouse. */
export async function assertWarehouseCanDispatch(m: EntityManager, warehouseId: string): Promise<void> {
  const [w] = await m.query(
    `SELECT w.code, w.is_active, gr.gstin, gr.status, gr.registration_type
       FROM warehouses w LEFT JOIN gst_registrations gr ON gr.id = w.gst_registration_id
      WHERE w.id = $1`,
    [warehouseId],
  );
  if (!w) throw new BadRequestException('Warehouse not found');
  if (!w.gstin) {
    throw new BadRequestException(
      `${w.code} has no GST registration, so no tax invoice can be issued from it. ` +
        `Link its GSTIN in Tax > GST registrations, or transfer the stock to a registered warehouse.`,
    );
  }
  if (w.status !== 'ACTIVE' || !['REGULAR', 'CASUAL_TAXABLE'].includes(w.registration_type)) {
    throw new BadRequestException(`${w.code}'s GST registration ${w.gstin} is ${String(w.status).toLowerCase()}; parcels cannot be invoiced under it.`);
  }
}
