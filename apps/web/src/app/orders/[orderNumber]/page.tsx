import React from 'react';
import { trackOrderByNumber } from '@/lib/api-client';
import { OrderTrackingClient } from '@/components/storefront/OrderTrackingClient';

export default async function OrderTrackingPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}) {
  const { orderNumber } = await params;
  const order = await trackOrderByNumber(orderNumber);
  return <OrderTrackingClient orderNumber={orderNumber} initialOrder={order} />;
}
