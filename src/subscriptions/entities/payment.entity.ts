import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { EcclesiasticalUnit } from '../../ecclesiastical-units/entities/ecclesiastical-unit.entity';
import { SubscriptionPlan } from './subscription-plan.entity';

export type PaymentPurpose = 'ABONNEMENT' | 'INTENTION';
export type PaymentOperator = 'MTN' | 'ORANGE';
export type PaymentStatus = 'EN_ATTENTE' | 'REUSSI' | 'ECHOUE';

@Entity('paiements')
export class Payment {
  @PrimaryGeneratedColumn()
  code: number;

  @Column({ type: 'uuid', unique: true })
  reference: string;

  @Column({ type: 'varchar' })
  objet: PaymentPurpose;

  @Column({ type: 'int', nullable: true })
  code_utilisateur: number | null;

  @Column({ type: 'int', nullable: true })
  code_unite_ecclesiale: number | null;

  @Column({ type: 'int', nullable: true })
  code_formule: number | null;

  @Column({ type: 'int', nullable: true })
  code_intention: number | null;

  @Column({ type: 'numeric', precision: 10, scale: 2, transformer: { to: (v) => v, from: (v) => Number(v) } })
  montant: number;

  @Column({ default: 'XAF' })
  devise: string;

  @Column({ type: 'varchar' })
  operateur: PaymentOperator;

  @Column({ type: 'varchar', nullable: true })
  telephone: string | null;

  @Column({ type: 'varchar', default: 'EN_ATTENTE' })
  statut: PaymentStatus;

  @Column({ type: 'varchar', nullable: true })
  reference_operateur: string | null;

  @Column({ type: 'text', nullable: true })
  url_paiement: string | null;

  @Column({ type: 'text', nullable: true })
  message: string | null;

  /** Provider-specific data (pay_token, notif_token, raw responses). Never sent to clients. */
  @Column({ type: 'jsonb', nullable: true, select: false })
  donnees: Record<string, any> | null;

  @CreateDateColumn()
  date_creation: Date;

  @UpdateDateColumn()
  date_modification: Date;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'code_utilisateur' })
  utilisateur: User | null;

  @ManyToOne(() => EcclesiasticalUnit, { nullable: true })
  @JoinColumn({ name: 'code_unite_ecclesiale' })
  unite: EcclesiasticalUnit | null;

  @ManyToOne(() => SubscriptionPlan, { nullable: true })
  @JoinColumn({ name: 'code_formule' })
  formule: SubscriptionPlan | null;
}
