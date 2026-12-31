import { Controller, Headers, HttpCode, Post, Req } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { PaymentConfirmationService } from './payment-confirmation.service';

/** Mounted with express.raw() in main.ts so the signature is checked over the exact bytes sent. */
export const RAZORPAY_WEBHOOK_PATH = '/api/v1/payments/razorpay/webhook';

/**
 * Razorpay → API (FR-PAY-006). Set this URL and RAZORPAY_WEBHOOK_SECRET in the Razorpay dashboard,
 * events payment.captured, payment.failed, order.paid and refund.processed.
 * - 200: received (applied, duplicate, or recorded and not acted on),
 * - 400: bad signature or not a Razorpay event (Razorpay should not retry these),
 * - 503: webhook secret not set; 5xx on any processing error, so Razorpay retries.
 */
@ApiTags('Payment Webhooks')
@Controller('api/v1/payments/razorpay')
export class PaymentWebhookController {
  constructor(private readonly confirmations: PaymentConfirmationService) {}

  @Post('webhook')
  @HttpCode(200)
  @ApiHeader({ name: 'x-razorpay-signature', required: true, description: 'HMAC-SHA256 of the raw body with RAZORPAY_WEBHOOK_SECRET' })
  @ApiHeader({ name: 'x-razorpay-event-id', required: false, description: 'Same on every redelivery; used to apply each event once' })
  @ApiOperation({ summary: 'Receive a signed Razorpay payment or refund event' })
  receive(
    @Req() req: Request,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Headers('x-razorpay-event-id') eventId: string | undefined,
  ) {
    return this.confirmations.handleRazorpayWebhook(req.body as Buffer, signature, eventId);
  }
}
