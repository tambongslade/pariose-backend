import { Logger } from '@nestjs/common';
import { PaymentProvider, InitiateResult, StatusResult } from './payment-provider';
import { Payment } from '../entities/payment.entity';

export interface OrangeMoneyConfig {
  baseUrl: string; // https://api.orange.com
  country: string; // cm
  authHeader: string; // "Basic xxx" from developer.orange.com
  merchantKey: string;
  returnUrl: string;
  cancelUrl: string;
  notifUrl: string;
  currency?: string; // "OUV" in the Orange dev environment, "XAF" in production
}

/**
 * Orange Money Web Payment (redirect flow).
 * Docs: https://developer.orange.com/apis/om-webpay
 * The app opens `payment_url`; Orange calls `notif_url` when done and we can poll
 * /transactionstatus.
 */
export class OrangeMoneyProvider implements PaymentProvider {
  readonly name = 'ORANGE';
  private readonly logger = new Logger(OrangeMoneyProvider.name);
  private token?: { value: string; expiresAt: number };

  constructor(private readonly cfg: OrangeMoneyConfig) {}

  private get api() {
    return `${this.cfg.baseUrl}/orange-money-webpay/${this.cfg.country}/v1`;
  }

  private async accessToken() {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.value;
    const res = await fetch(`${this.cfg.baseUrl}/oauth/v3/token`, {
      method: 'POST',
      headers: {
        Authorization: this.cfg.authHeader,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'grant_type=client_credentials',
    });
    if (!res.ok) throw new Error(`Orange token error ${res.status}: ${await res.text()}`);
    const json: any = await res.json();
    this.token = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    return this.token.value;
  }

  async initiate(payment: Payment): Promise<InitiateResult> {
    const token = await this.accessToken();
    const orderId = payment.reference.replace(/-/g, '').slice(0, 30);
    const res = await fetch(`${this.api}/webpayment`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        merchant_key: this.cfg.merchantKey,
        currency: this.cfg.currency ?? payment.devise,
        order_id: orderId,
        amount: Math.round(payment.montant),
        return_url: `${this.cfg.returnUrl}?reference=${payment.reference}`,
        cancel_url: `${this.cfg.cancelUrl}?reference=${payment.reference}`,
        notif_url: this.cfg.notifUrl,
        lang: 'fr',
        reference: 'Paroisse Connect',
      }),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok || !json.payment_url) {
      this.logger.error(`Orange webpayment failed ${res.status}: ${JSON.stringify(json)}`);
      throw new Error(`Orange Money a refusé la demande (${res.status})`);
    }
    return {
      providerReference: orderId,
      paymentUrl: json.payment_url,
      message: 'Finalisez le paiement sur la page Orange Money.',
      data: { order_id: orderId, pay_token: json.pay_token, notif_token: json.notif_token },
    };
  }

  async checkStatus(payment: Payment, data: Record<string, any> | null): Promise<StatusResult> {
    if (!data?.pay_token) return { status: 'EN_ATTENTE' };
    const token = await this.accessToken();
    const res = await fetch(`${this.api}/transactionstatus`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        order_id: data.order_id,
        amount: Math.round(payment.montant),
        pay_token: data.pay_token,
      }),
    });
    if (!res.ok) throw new Error(`Orange status error ${res.status}`);
    const json: any = await res.json();
    const s = String(json.status ?? '').toUpperCase();
    if (s === 'SUCCESS') return { status: 'REUSSI', providerReference: json.txnid };
    if (['FAILED', 'EXPIRED', 'CANCELLED'].includes(s)) return { status: 'ECHOUE', message: s };
    return { status: 'EN_ATTENTE' };
  }
}
