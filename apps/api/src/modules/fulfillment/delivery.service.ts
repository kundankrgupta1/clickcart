import { Injectable } from '@nestjs/common';
import { CartDeliveryEstimateDto, DeliveryCheckDto } from './dto/fulfillment.dto';
import { DeliveryPlan, PlannedShipment, ShipmentPlannerService } from './shipment-planner.service';

const publicWarehouse = (s: PlannedShipment) => ({
  name: s.warehouse.name,
  city: s.warehouse.city,
  state: s.warehouse.state,
});

/** Shapes planner output into the public delivery API contract. */
@Injectable()
export class DeliveryService {
  constructor(private readonly planner: ShipmentPlannerService) {}

  /** POST /api/v1/delivery/check: one product to one PIN code. */
  async checkProduct(dto: DeliveryCheckDto) {
    const quantity = dto.quantity ?? 1;
    const plan = await this.planner.plan(dto.deliveryPincode, [
      { productId: dto.productId, variantId: dto.variantId, quantity },
    ]);
    // A single product may still be split across warehouses when no one site has `quantity`.
    const primary = plan.shipments[0];

    return {
      deliverable: plan.deliverable,
      deliveryPincode: plan.deliveryPincode,
      productId: dto.productId,
      variantId: primary?.lines[0]?.variant.id ?? dto.variantId ?? null,
      quantity,
      warehouseId: primary?.warehouse.id ?? null,
      shipsFrom: primary ? publicWarehouse(primary) : null,
      packageCount: plan.shipments.length,
      estimatedDelivery: plan.deliverable ? plan.estimate : null,
      codAvailable: plan.codAvailable,
      shippingChargeCents: plan.deliverable ? plan.shippingCents : null,
      freeShippingApplied: plan.freeShippingApplied,
      message: plan.message,
    };
  }

  /** POST /api/v1/cart/estimate-delivery: whole cart, grouped per warehouse. */
  async estimateCart(dto: CartDeliveryEstimateDto) {
    return DeliveryService.toPublicPlan(await this.planner.plan(dto.deliveryPincode, dto.items));
  }

  static toPublicPlan(plan: DeliveryPlan) {
    return {
      deliverable: plan.deliverable,
      deliveryPincode: plan.deliveryPincode,
      shipments: plan.shipments.map((s, i) => ({
        index: i + 1,
        warehouseId: s.warehouse.id,
        shipsFrom: publicWarehouse(s),
        serviceable: s.serviceable,
        courierName: s.courierName,
        estimatedDelivery: s.estimate,
        codAvailable: s.codAvailable,
        shippingChargeCents: s.rateCents,
        chargeableWeightKg: s.chargeableWeightKg,
        items: s.lines.map((l) => ({
          productId: l.variant.productId,
          variantId: l.variant.id,
          sku: l.variant.sku,
          productTitle: l.variant.product.title,
          quantity: l.quantity,
        })),
      })),
      unavailable: plan.unavailable,
      subtotalCents: plan.subtotalCents,
      rawShippingChargeCents: plan.rawShippingCents,
      shippingChargeCents: plan.shippingCents,
      freeShippingApplied: plan.freeShippingApplied,
      codAvailable: plan.codAvailable,
      estimatedDelivery: plan.estimate,
      message: plan.message,
    };
  }
}
