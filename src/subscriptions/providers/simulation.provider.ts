import { PaymentProvider, InitiateResult, StatusResult } from './payment-provider';
import { Payment } from '../entities/payment.entity';

/**
 * Development/testing provider. No money moves.
 * The payment succeeds automatically after PAYMENT_SIMULATION_DELAY_SECONDS when
 * polled, or immediately via POST /payments/:reference/simulate.
 * Phone numbers ending in "0000" fail — handy to test the failure path.
 */
export class SimulationProvider implements PaymentProvider {
  readonly name = 'SIMULATION';

  constructor(private readonly delaySeconds: number) {}

  async initiate(payment: Payment): Promise<InitiateResult> {
    return {
      providerReference: `SIM-${payment.reference.slice(0, 8).toUpperCase()}`,
      message:
        payment.operateur === 'MTN'
          ? 'Simulation : confirmez le paiement MTN MoMo sur votre téléphone.'
          : 'Simulation : confirmez le paiement Orange Money sur votre téléphone.',
    };
  }

  async checkStatus(payment: Payment): Promise<StatusResult> {
    const age = (Date.now() - new Date(payment.date_creation).getTime()) / 1000;
    if (age < this.delaySeconds) return { status: 'EN_ATTENTE' };
    if (payment.telephone?.endsWith('0000')) {
      return { status: 'ECHOUE', message: 'Simulation : paiement refusé' };
    }
    return { status: 'REUSSI' };
  }
}
