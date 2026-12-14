import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { Payment, PaymentOperator } from './entities/payment.entity';
import { SubscriptionsService } from './subscriptions.service';
import { PaymentProvider, StatusResult } from './providers/payment-provider';
import { SimulationProvider } from './providers/simulation.provider';
import { MtnMomoProvider } from './providers/mtn-momo.provider';
import { OrangeMoneyProvider } from './providers/orange-money.provider';
import { CheckoutDto, PayIntentionDto, QueryPaymentsDto } from './dto/subscription.dto';
import { EcclesiasticalUnit } from '../ecclesiastical-units/entities/ecclesiastical-unit.entity';
import { MassIntention } from '../celebrations/entities/mass-intention.entity';
import { User } from '../users/entities/user.entity';

const STAFF = ['ADMIN', 'SUPER_ADMIN', 'PRIEST', 'DEACON'];

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly providers: Record<PaymentOperator, PaymentProvider>;
  readonly simulation: boolean;

  constructor(
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectRepository(EcclesiasticalUnit) private readonly units: Repository<EcclesiasticalUnit>,
    @InjectRepository(MassIntention) private readonly intentions: Repository<MassIntention>,
    private readonly subscriptions: SubscriptionsService,
    private readonly dataSource: DataSource,
    config: ConfigService,
  ) {
    this.simulation = (config.get('PAYMENT_MODE') ?? 'simulation') !== 'live';
    if (this.simulation) {
      const sim = new SimulationProvider(Number(config.get('PAYMENT_SIMULATION_DELAY_SECONDS') ?? 5));
      this.providers = { MTN: sim, ORANGE: sim };
      this.logger.warn('PAYMENT_MODE=simulation — no real money is collected');
    } else {
      const apiBase = config.get<string>('PUBLIC_API_URL') ?? 'http://localhost:3000/api/v1';
      this.providers = {
        MTN: new MtnMomoProvider({
          baseUrl: config.get('MTN_MOMO_BASE_URL') ?? 'https://sandbox.momodeveloper.mtn.com',
          subscriptionKey: config.getOrThrow('MTN_MOMO_SUBSCRIPTION_KEY'),
          apiUser: config.getOrThrow('MTN_MOMO_API_USER'),
          apiKey: config.getOrThrow('MTN_MOMO_API_KEY'),
          targetEnvironment: config.get('MTN_MOMO_TARGET_ENV') ?? 'sandbox',
          callbackUrl: config.get('MTN_MOMO_CALLBACK_URL') ?? `${apiBase}/payments/callback/mtn`,
          currency: config.get('MTN_MOMO_CURRENCY'),
        }),
        ORANGE: new OrangeMoneyProvider({
          baseUrl: config.get('ORANGE_MONEY_BASE_URL') ?? 'https://api.orange.com',
          country: config.get('ORANGE_MONEY_COUNTRY') ?? 'cm',
          authHeader: config.getOrThrow('ORANGE_MONEY_AUTH_HEADER'),
          merchantKey: config.getOrThrow('ORANGE_MONEY_MERCHANT_KEY'),
          returnUrl: config.get('ORANGE_MONEY_RETURN_URL') ?? `${apiBase}/payments/return`,
          cancelUrl: config.get('ORANGE_MONEY_CANCEL_URL') ?? `${apiBase}/payments/return`,
          notifUrl: config.get('ORANGE_MONEY_NOTIF_URL') ?? `${apiBase}/payments/callback/orange`,
          currency: config.get('ORANGE_MONEY_CURRENCY'),
        }),
      };
    }
  }

  private static present(p: Payment) {
    const { donnees, ...rest } = p as any;
    return rest;
  }

  private async start(payment: Payment) {
    const provider = this.providers[payment.operateur];
    try {
      const r = await provider.initiate(payment);
      payment.reference_operateur = r.providerReference ?? null;
      payment.url_paiement = r.paymentUrl ?? null;
      payment.message = r.message;
      payment.donnees = { provider: provider.name, ...(r.data ?? {}) };
      await this.payments.save(payment);
    } catch (e) {
      payment.statut = 'ECHOUE';
      payment.message = (e as Error).message;
      await this.payments.save(payment);
      throw new BadGatewayException(payment.message);
    }
    return { ...PaymentsService.present(payment), simulation: this.simulation };
  }

  // -------------------------------------------------------------- initiate

  async checkoutSubscription(user: User, dto: CheckoutDto) {
    const unit = await this.units.findOneBy({ code: dto.code_unite_ecclesiale });
    if (!unit) throw new NotFoundException('Paroisse introuvable');
    const plan = await this.subscriptions.getPlan(dto.code_formule);
    if (!plan.actif) throw new BadRequestException("Cette formule n'est plus disponible");

    const payment = this.payments.create({
      reference: randomUUID(),
      objet: 'ABONNEMENT',
      code_utilisateur: user.code,
      code_unite_ecclesiale: unit.code,
      code_formule: plan.code,
      montant: plan.montant,
      devise: plan.devise,
      operateur: dto.operateur,
      telephone: dto.telephone,
      statut: 'EN_ATTENTE',
    });
    await this.payments.save(payment);
    return this.start(payment);
  }

  async payIntention(user: User | undefined, dto: PayIntentionDto) {
    const intention = await this.intentions.findOneBy({ code: dto.code_intention });
    if (!intention) throw new NotFoundException('Intention introuvable');
    if (intention.statut_paiement === 'PAYE') {
      throw new BadRequestException('Cette intention est déjà payée');
    }
    const payment = this.payments.create({
      reference: randomUUID(),
      objet: 'INTENTION',
      code_utilisateur: user?.code ?? null,
      code_unite_ecclesiale: intention.code_unite_ecclesiale ?? null,
      code_intention: intention.code,
      montant: dto.montant,
      devise: 'XAF',
      operateur: dto.operateur,
      telephone: dto.telephone,
      statut: 'EN_ATTENTE',
    });
    await this.payments.save(payment);
    await this.intentions.update(intention.code, { statut_paiement: 'EN_ATTENTE' });
    return this.start(payment);
  }

  // ---------------------------------------------------------------- status

  private async loadWithData(reference: string) {
    const p = await this.payments
      .createQueryBuilder('p')
      .addSelect('p.donnees')
      .where('p.reference = :reference', { reference })
      .getOne();
    if (!p) throw new NotFoundException('Paiement introuvable');
    return p;
  }

  /** Apply a final status once (idempotent) and run the side effects. */
  private async settle(reference: string, result: StatusResult) {
    if (result.status === 'EN_ATTENTE') return;
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Payment);
      const p = await repo
        .createQueryBuilder('p')
        .setLock('pessimistic_write')
        .where('p.reference = :reference', { reference })
        .getOne();
      if (!p || p.statut !== 'EN_ATTENTE') return; // already settled

      p.statut = result.status;
      if (result.providerReference) p.reference_operateur = result.providerReference;
      p.message =
        result.message ??
        (result.status === 'REUSSI' ? 'Paiement confirmé' : 'Paiement échoué');
      await repo.save(p);

      if (p.objet === 'ABONNEMENT' && result.status === 'REUSSI') {
        const plan = await this.subscriptions.getPlan(p.code_formule!);
        await this.subscriptions.activate(manager, p.code_utilisateur!, p.code_unite_ecclesiale!, plan);
      }
      if (p.objet === 'INTENTION' && p.code_intention) {
        await manager.getRepository(MassIntention).update(p.code_intention, {
          statut_paiement: result.status === 'REUSSI' ? 'PAYE' : 'NON_PAYE',
          ...(result.status === 'REUSSI'
            ? { montant_verse: String(p.montant), date_versement: new Date() }
            : {}),
        });
      }
    });
  }

  private assertOwner(p: Payment, user?: User) {
    const isStaff = user?.roles?.some((r) => STAFF.includes(r.libelle));
    // Anonymous intention payments can be polled by reference (an unguessable UUID).
    if (p.code_utilisateur && p.code_utilisateur !== user?.code && !isStaff) {
      throw new ForbiddenException();
    }
  }

  /** Returns the payment, asking the operator for an update while it is pending. */
  async status(reference: string, user?: User) {
    let p = await this.loadWithData(reference);
    this.assertOwner(p, user);
    if (p.statut === 'EN_ATTENTE') {
      try {
        const r = await this.providers[p.operateur].checkStatus(p, p.donnees);
        await this.settle(reference, r);
        p = await this.loadWithData(reference);
      } catch (e) {
        this.logger.warn(`Status check failed for ${reference}: ${(e as Error).message}`);
      }
    }
    return { ...PaymentsService.present(p), simulation: this.simulation };
  }

  async simulate(reference: string, user: User | undefined, success: boolean) {
    if (!this.simulation) throw new ForbiddenException('Simulation disabled (PAYMENT_MODE=live)');
    const p = await this.loadWithData(reference);
    this.assertOwner(p, user);
    await this.settle(reference, {
      status: success ? 'REUSSI' : 'ECHOUE',
      message: success ? 'Simulation : paiement confirmé' : 'Simulation : paiement refusé',
    });
    return this.status(reference, user);
  }

  // ------------------------------------------------------------- callbacks

  /** MTN calls X-Callback-Url with { externalId, status, financialTransactionId }. */
  async mtnCallback(body: any) {
    const reference = body?.externalId ?? body?.referenceId;
    if (!reference) return { ok: false };
    // Never trust the callback body: re-check with MTN.
    await this.status(reference, { code: -1, roles: [{ libelle: 'SUPER_ADMIN' }] } as any).catch(
      () => undefined,
    );
    return { ok: true };
  }

  /** Orange calls notif_url with { status, notif_token, txnid }. */
  async orangeCallback(body: any) {
    if (!body?.notif_token) return { ok: false };
    const p = await this.payments
      .createQueryBuilder('p')
      .addSelect('p.donnees')
      .where("p.donnees->>'notif_token' = :t", { t: body.notif_token })
      .getOne();
    if (!p) return { ok: false };
    const status = String(body.status).toUpperCase();
    await this.settle(p.reference, {
      status: status === 'SUCCESS' ? 'REUSSI' : status === 'FAILED' ? 'ECHOUE' : 'EN_ATTENTE',
      providerReference: body.txnid,
    });
    return { ok: true };
  }

  // ----------------------------------------------------------------- lists

  async mine(userId: number) {
    const rows = await this.payments.find({
      where: { code_utilisateur: userId },
      relations: ['formule', 'unite'],
      order: { date_creation: 'DESC' },
      take: 50,
    });
    return rows.map(PaymentsService.present);
  }

  async findAll(q: QueryPaymentsDto) {
    const { page = 1, limit = 20 } = q;
    const qb = this.payments
      .createQueryBuilder('p')
      .leftJoinAndSelect('p.formule', 'formule')
      .leftJoinAndSelect('p.unite', 'unite')
      .leftJoin('p.utilisateur', 'u')
      .addSelect(['u.code', 'u.username', 'u.email', 'u.noms', 'u.prenoms']);
    if (q.statut) qb.andWhere('p.statut = :statut', { statut: q.statut });
    if (q.objet) qb.andWhere('p.objet = :objet', { objet: q.objet });
    if (q.operateur) qb.andWhere('p.operateur = :op', { op: q.operateur });
    qb.orderBy('p.date_creation', 'DESC').skip((page - 1) * limit).take(limit);
    const [rows, total] = await qb.getManyAndCount();
    const sums = await this.payments
      .createQueryBuilder('p')
      .select('COALESCE(SUM(p.montant) FILTER (WHERE p.statut = \'REUSSI\'), 0)', 'encaisse')
      .addSelect("COUNT(*) FILTER (WHERE p.statut = 'EN_ATTENTE')", 'en_attente')
      .getRawOne();
    return {
      data: rows.map(PaymentsService.present),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
      summary: { total_encaisse: Number(sums.encaisse), en_attente: Number(sums.en_attente) },
      simulation: this.simulation,
    };
  }
}
