import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

/**
 * Outbound email (SMTP) and SMS.
 *
 * Email: configure SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASSWORD / SMTP_FROM.
 * SMS:   SMS_PROVIDER=twilio with TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM,
 *        or SMS_PROVIDER=http with SMS_HTTP_URL (+ optional SMS_HTTP_TOKEN) for a local
 *        gateway that accepts JSON { to, message }.
 * When a channel is not configured the message is written to the log instead
 * (fine for development, never for production).
 */
@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);
  private transporter?: nodemailer.Transporter;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>('SMTP_HOST');
    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port: Number(this.config.get('SMTP_PORT') ?? 587),
        secure: String(this.config.get('SMTP_SECURE') ?? 'false') === 'true',
        auth: this.config.get('SMTP_USER')
          ? {
              user: this.config.get<string>('SMTP_USER'),
              pass: this.config.get<string>('SMTP_PASSWORD'),
            }
          : undefined,
      });
    }
  }

  get emailConfigured() {
    return !!this.transporter;
  }

  get smsConfigured() {
    const p = this.config.get<string>('SMS_PROVIDER');
    return p === 'twilio' || p === 'http';
  }

  async sendEmail(to: string, subject: string, text: string, html?: string) {
    if (!this.transporter) {
      this.logger.warn(`[EMAIL not configured] to=${to} subject="${subject}" body="${text}"`);
      return;
    }
    await this.transporter.sendMail({
      from: this.config.get<string>('SMTP_FROM') ?? 'Paroisse Connect <no-reply@paroisse-connect.app>',
      to,
      subject,
      text,
      html,
    });
  }

  async sendSms(to: string, message: string) {
    const provider = this.config.get<string>('SMS_PROVIDER');
    if (provider === 'twilio') {
      const sid = this.config.get<string>('TWILIO_ACCOUNT_SID');
      const token = this.config.get<string>('TWILIO_AUTH_TOKEN');
      const from = this.config.get<string>('TWILIO_FROM');
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ To: to, From: from ?? '', Body: message }),
        },
      );
      if (!res.ok) throw new Error(`Twilio SMS failed: ${res.status} ${await res.text()}`);
      return;
    }
    if (provider === 'http') {
      const url = this.config.get<string>('SMS_HTTP_URL')!;
      const token = this.config.get<string>('SMS_HTTP_TOKEN');
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ to, message }),
      });
      if (!res.ok) throw new Error(`SMS gateway failed: ${res.status}`);
      return;
    }
    this.logger.warn(`[SMS not configured] to=${to} message="${message}"`);
  }
}
