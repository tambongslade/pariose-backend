import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { SubscriptionPlan } from './subscription-plan.entity';
import { EcclesiasticalUnit } from '../../ecclesiastical-units/entities/ecclesiastical-unit.entity';
import { User } from '../../users/entities/user.entity';

export type SubscriptionStatus = 'GRATUIT' | 'ACTIF' | 'EXPIRE' | 'ANNULE';

/** Row of abonnement_unite_ecclesiale (user ↔ parish), extended for paid plans. */
@Entity('abonnement_unite_ecclesiale')
export class Subscription {
  @PrimaryGeneratedColumn()
  code: number;

  @Column()
  code_unite_ecclesiale: number;

  @Column()
  code_utilisateur: number;

  @Column({ type: 'int', nullable: true })
  code_formule: number | null;

  @Column({ type: 'varchar', default: 'GRATUIT' })
  statut: SubscriptionStatus;

  @Column({ type: 'timestamp', nullable: true })
  date_debut: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  date_fin: Date | null;

  @CreateDateColumn()
  date_creation: Date;

  @UpdateDateColumn()
  date_modification: Date;

  @ManyToOne(() => SubscriptionPlan, { nullable: true })
  @JoinColumn({ name: 'code_formule' })
  formule: SubscriptionPlan | null;

  @ManyToOne(() => EcclesiasticalUnit)
  @JoinColumn({ name: 'code_unite_ecclesiale' })
  unite: EcclesiasticalUnit;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'code_utilisateur' })
  utilisateur: User;
}
