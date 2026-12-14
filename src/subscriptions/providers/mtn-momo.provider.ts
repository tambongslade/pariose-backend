import { Logger } from '@nestjs/common';
import { PaymentProvider, InitiateResult, StatusResult } from './payment-provider';
import { Payment } from '../entities/payment.entity';

export interface MtnMomoConfig {
  baseUrl: string; // https://sandbox.momodeveloper.mtn.com | https://proxy.momoapi.mtn.com
  subscriptionKey: string; // Collections product primary key
  apiUser: string;
  apiKey: string;
  targetEnvironment: string; // sandbox | mtncameroon
  callbackUrl?: string;
  currency?: string; // sandbox only accepts EUR
}

/**
 * MTN Mobile Money — Collections "Request to Pay".
 * Docs: https://momodeveloper.mtn.com/api-documentation
 * The customer receives a USSD prompt and confirms with their PIN.
 */
export class MtnMomoProvider implements PaymentProvider {
  readonly name = 'MTN';
  private readonly logger = new Logger(MtnMomoProvider.name);
  private token?: { value: string; expiresAt: number };

  constructor(private readonly cfg: MtnMomoConfig) {}

  private async accessToken() {
    if (this.token && this.token.expiresAt > Date.now() + 30_000) return this.token.value;
    const res = await fetch(`${this.cfg.baseUrl}/collection/token/`, {
      method: 'POST',
      headers: {
        Authorization:
          'Basic ' + Buffer.from(`${this.cfg.apiUser}:${this.cfg.apiKey}`).toString('base64'),
        'Ocp-Apim-Subscription-Key': this.cfg.subscriptionKey,
      },
    });
    if (!res.ok) throw new Error(`MTN token error ${res.status}: ${await res.text()}`);
    const json: any = await res.json();
    this.token = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
    return this.token.value;
  }

  /** MSISDN without "+" or spaces, with Cameroon prefix if missing. */
  private msisdn(phone: string) {
    const digits = phone.replace(/\D/g, '');
    return digits.length === 9 ? `237${digits}` : digits;
  }

  async initiate(payment: Payment): Promise<InitiateResult> {
    const token = await this.accessToken();
    const res = await fetch(`${this.cfg.baseUrl}/collection/v1_0/requesttopay`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Reference-Id': payment.reference,
        'X-Target-Environment': this.cfg.targetEnvironment,
        'Ocp-Apim-Subscription-Key': this.cfg.subscriptionKey,
        'Content-Type': 'application/json',
        ...(this.cfg.callbackUrl ? { 'X-Callback-Url': this.cfg.callbackUrl } : {}),
      },
      body: JSON.stringify({
        amount: String(Math.round(payment.montant)),
        currency: this.cfg.currency ?? payment.devise,
        externalId: payment.reference,
        payer: { partyIdType: 'MSISDN', partyId: this.msisdn(payment.telephone ?? '') },
        payerMessage: 'Paroisse Connect',
        payeeNote: `${payment.objet} ${payment.reference}`,
      }),
    });
    if (res.status !== 202) {
      const body = await res.text();
      this.logger.error(`MTN requesttopay failed ${res.status}: ${body}`);
      throw new Error(`MTN MoMo a refusé la demande (${res.status})`);
    }
    return {
      providerReference: payment.reference,
      message: 'Confirmez le paiement sur votre téléphone MTN (code PIN MoMo).',
    };
  }

  async checkStatus(payment: Payment): Promise<StatusResult> {
    const token = await this.accessToken();
    const res = await fetch(
      `${this.cfg.baseUrl}/collection/v1_0/requesttopay/${payment.reference}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Target-Environment': this.cfg.targetEnvironment,
          'Ocp-Apim-Subscription-Key': this.cfg.subscriptionKey,
        },
      },
    );
    if (!res.ok) throw new Error(`MTN status error ${res.status}`);
    const json: any = await res.json();
    const map: Record<string, StatusResult['status']> = {
      SUCCESSFUL: 'REUSSI',
      FAILED: 'ECHOUE',
      REJECTED: 'ECHOUE',
      TIMEOUT: 'ECHOUE',
      PENDING: 'EN_ATTENTE',
    };
    return {
      status: map[json.status] ?? 'EN_ATTENTE',
      providerReference: json.financialTransactionId ?? payment.reference,
      message: json.reason ? String(json.reason?.message ?? json.reason) : undefined,
    };
  }
}
