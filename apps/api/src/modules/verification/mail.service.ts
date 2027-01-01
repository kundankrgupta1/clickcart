import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface MailResult {
  /** 'resend': accepted by Resend. 'log': no RESEND_API_KEY outside production, printed to the API log. */
  via: 'resend' | 'log';
  id: string | null;
}

/**
 * Transactional email through Resend (https://resend.com/docs/api-reference/emails/send-email).
 * RESEND_API_KEY and MAIL_FROM come from the environment and are never logged.
 * Note: Resend's shared sender onboarding@resend.dev only delivers to the Resend account's own
 * address; other recipients are refused until a domain is verified in Resend.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {}

  get mode(): 'resend' | 'log' | 'unavailable' {
    if (this.config.get<string>('RESEND_API_KEY')) return 'resend';
    return this.config.get<string>('NODE_ENV') === 'production' ? 'unavailable' : 'log';
  }

  async send(msg: MailMessage): Promise<MailResult> {
    const mode = this.mode;
    if (mode === 'unavailable') throw new ServiceUnavailableException('Email is not configured on this server (RESEND_API_KEY).');
    if (mode === 'log') {
      // Development only: the text is printed so OTP flows can be tried without a mail provider.
      this.logger.warn(`[Email not sent: RESEND_API_KEY missing] To=${msg.to} Subject="${msg.subject}"\n${msg.text}`);
      return { via: 'log', id: null };
    }
    let res: Response;
    try {
      res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.config.get<string>('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: this.config.get<string>('MAIL_FROM') || 'onboarding@resend.dev',
          to: [msg.to],
          subject: msg.subject,
          html: msg.html,
          text: msg.text,
        }),
      });
    } catch (err) {
      this.logger.error(`Resend unreachable: ${(err as Error).message}`);
      throw new ServiceUnavailableException('The email service could not be reached. Please try again shortly.');
    }
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      this.logger.warn(`Resend refused the email (${res.status}): ${body.message ?? 'no message'}`);
      throw new ServiceUnavailableException(`The email could not be sent${body.message ? `: ${body.message}` : ''}.`);
    }
    return { via: 'resend', id: body.id ?? null };
  }
}
