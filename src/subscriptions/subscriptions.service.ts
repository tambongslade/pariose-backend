import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EntityManager, LessThan, MoreThan, Repository } from 'typeorm';
import { Subscription } from './entities/subscription.entity';
import { SubscriptionPlan } from './entities/subscription-plan.entity';
import { CreatePlanDto, QuerySubscriptionsDto, UpdatePlanDto } from './dto/subscription.dto';

@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    @InjectRepository(Subscription)
    private readonly subs: Repository<Subscription>,
    @InjectRepository(SubscriptionPlan)
    private readonly plans: Repository<SubscriptionPlan>,
  ) {}

  // ------------------------------------------------------------------ plans

  listPlans(includeInactive = false) {
    return this.plans.find({
      where: includeInactive ? {} : { actif: true },
      order: { ordre: 'ASC', montant: 'ASC' },
    });
  }

  async getPlan(code: number) {
    const plan = await this.plans.findOneBy({ code });
    if (!plan) throw new NotFoundException('Formule introuvable');
    return plan;
  }

  createPlan(dto: CreatePlanDto) {
    return this.plans.save(this.plans.create(dto));
  }

  async updatePlan(code: number, dto: UpdatePlanDto) {
    const plan = await this.getPlan(code);
    Object.assign(plan, dto);
    return this.plans.save(plan);
  }

  // ---------------------------------------------------------- subscriptions

  private static isActive(s: Subscription) {
    return s.statut === 'ACTIF' && !!s.date_fin && s.date_fin > new Date();
  }

  private static present(s: Subscription) {
    const active = SubscriptionsService.isActive(s);
    return {
      ...s,
      statut: s.statut === 'ACTIF' && !active ? 'EXPIRE' : s.statut,
      actif: active,
      jours_restants: active
        ? Math.ceil((s.date_fin!.getTime() - Date.now()) / 86_400_000)
        : 0,
    };
  }

  async mySubscriptions(userId: number) {
    const rows = await this.subs.find({
      where: { code_utilisateur: userId },
      relations: ['formule', 'unite'],
      order: { date_fin: 'DESC' },
    });
    return rows.map(SubscriptionsService.present);
  }

  /** Parish ids where the user has a paid, non-expired subscription. */
  async activeUnitIds(userId: number): Promise<number[]> {
    const rows = await this.subs.find({
      select: ['code_unite_ecclesiale'],
      where: { code_utilisateur: userId, statut: 'ACTIF', date_fin: MoreThan(new Date()) },
    });
    return rows.map((r) => r.code_unite_ecclesiale);
  }

  async findAll(q: QuerySubscriptionsDto) {
    const { page = 1, limit = 20 } = q;
    const qb = this.subs
      .createQueryBuilder('s')
      .leftJoinAndSelect('s.formule', 'formule')
      .leftJoinAndSelect('s.unite', 'unite')
      .leftJoin('s.utilisateur', 'u')
      .addSelect(['u.code', 'u.username', 'u.email', 'u.noms', 'u.prenoms', 'u.contact_1']);
    if (q.code_unite_ecclesiale) {
      qb.andWhere('s.code_unite_ecclesiale = :unit', { unit: q.code_unite_ecclesiale });
    }
    if (q.statut === 'ACTIF') {
      qb.andWhere("s.statut = 'ACTIF' AND s.date_fin > NOW()");
    } else if (q.statut === 'EXPIRE') {
      qb.andWhere("(s.statut = 'EXPIRE' OR (s.statut = 'ACTIF' AND s.date_fin <= NOW()))");
    } else if (q.statut) {
      qb.andWhere('s.statut = :statut', { statut: q.statut });
    }
    qb.orderBy('s.date_modification', 'DESC').skip((page - 1) * limit).take(limit);
    const [rows, total] = await qb.getManyAndCount();
    return {
      data: rows.map(SubscriptionsService.present),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async stats() {
    const raw = await this.subs
      .createQueryBuilder('s')
      .select("COUNT(*) FILTER (WHERE s.statut = 'ACTIF' AND s.date_fin > NOW())", 'actifs')
      .addSelect("COUNT(*) FILTER (WHERE s.statut = 'EXPIRE' OR (s.statut = 'ACTIF' AND s.date_fin <= NOW()))", 'expires')
      .addSelect("COUNT(*) FILTER (WHERE s.statut = 'GRATUIT')", 'gratuits')
      .getRawOne();
    return {
      actifs: Number(raw.actifs),
      expires: Number(raw.expires),
      gratuits: Number(raw.gratuits),
    };
  }

  /**
   * Activate/extend a paid subscription. Called inside the payment transaction.
   * If the user is still active, the new period is appended to the current one.
   */
  async activate(
    manager: EntityManager,
    userId: number,
    unitId: number,
    plan: SubscriptionPlan,
  ) {
    const repo = manager.getRepository(Subscription);
    let sub = await repo.findOneBy({ code_utilisateur: userId, code_unite_ecclesiale: unitId });
    const now = new Date();
    const stillActive = sub && SubscriptionsService.isActive(sub);
    const start = stillActive ? sub!.date_fin! : now;
    const end = new Date(start.getTime() + plan.duree_jours * 86_400_000);
    if (!sub) {
      sub = repo.create({ code_utilisateur: userId, code_unite_ecclesiale: unitId });
    }
    sub.code_formule = plan.code;
    sub.statut = 'ACTIF';
    sub.date_debut = stillActive ? sub.date_debut : now;
    sub.date_fin = end;
    return repo.save(sub);
  }

  @Cron(CronExpression.EVERY_HOUR)
  async expireOld() {
    const res = await this.subs.update(
      { statut: 'ACTIF', date_fin: LessThan(new Date()) },
      { statut: 'EXPIRE' },
    );
    if (res.affected) this.logger.log(`Expired ${res.affected} subscription(s)`);
  }
}
