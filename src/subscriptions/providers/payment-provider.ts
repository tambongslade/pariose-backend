import { Payment } from '../entities/payment.entity';

export interface InitiateResult {
  /** Operator-side transaction reference */
  providerReference?: string;
  /** For redirect flows (Orange Money WebPay): URL to open in a browser */
  paymentUrl?: string;
  /** Message to show the user (e.g. "confirm on your phone") */
  message: string;
  /** Data to persist privately (tokens…) */
  data?: Record<string, any>;
}

export interface StatusResult {
  status: 'EN_ATTENTE' | 'REUSSI' | 'ECHOUE';
  providerReference?: string;
  message?: string;
}

export interface PaymentProvider {
  readonly name: string;
  initiate(payment: Payment): Promise<InitiateResult>;
  checkStatus(payment: Payment, data: Record<string, any> | null): Promise<StatusResult>;
}
