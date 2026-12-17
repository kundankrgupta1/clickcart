import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Order, OrderStatus } from '../../database/entities';

@Injectable()
export class OrderNotificationService {
  private readonly logger = new Logger(OrderNotificationService.name);
  private readonly resendApiKey: string;
  private readonly mailFrom: string;

  constructor(private readonly config: ConfigService) {
    this.resendApiKey = this.config.get<string>('RESEND_API_KEY') || '';
    this.mailFrom = this.config.get<string>('MAIL_FROM') || 'onboarding@resend.dev';
  }

  async sendStatusEmail(order: Order, status: OrderStatus, note?: string): Promise<boolean> {
    const subject = `Order ${order.orderNumber} — ${status.replace(/_/g, ' ')}`;
    const html = `
      <div style="font-family: system-ui, sans-serif; color: #0F172A; max-width: 560px;">
        <h2>Order Update: ${order.orderNumber}</h2>
        <p>Hi ${order.customerName},</p>
        <p>Your order status is now <strong>${status.replace(/_/g, ' ')}</strong>.</p>
        ${order.courierName ? `<p><strong>Courier:</strong> ${order.courierName}<br/><strong>Tracking #:</strong> ${order.trackingNumber || 'Pending'}</p>` : ''}
        ${note ? `<p><em>${note}</em></p>` : ''}
        <p>Thank you for shopping with Clickcart.</p>
      </div>
    `;

    if (!this.resendApiKey) {
      this.logger.log(`[Email Sandbox] To=${order.customerEmail} Subject="${subject}"`);
      return true;
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.mailFrom,
          to: [order.customerEmail],
          subject,
          html,
        }),
      });
      if (!response.ok) {
        this.logger.warn(`Resend email returned ${response.status}`);
        return false;
      }
      this.logger.log(`[Resend Email Sent] To=${order.customerEmail} Order=${order.orderNumber}`);
      return true;
    } catch (err) {
      this.logger.error('Failed to dispatch email via Resend', err);
      return false;
    }
  }
}
