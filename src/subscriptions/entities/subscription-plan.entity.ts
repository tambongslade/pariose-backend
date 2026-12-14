import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('formules_abonnement')
export class SubscriptionPlan {
  @PrimaryGeneratedColumn()
  code: number;

  /** HEBDOMADAIRE | MENSUEL | ANNUEL */
  @Column({ unique: true })
  code_formule: string;

  @Column()
  libelle: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column()
  duree_jours: number;

  @Column({ type: 'numeric', precision: 10, scale: 2, transformer: { to: (v) => v, from: (v) => Number(v) } })
  montant: number;

  @Column({ default: 'XAF' })
  devise: string;

  @Column({ default: 0 })
  ordre: number;

  @Column({ default: true })
  actif: boolean;

  @CreateDateColumn()
  date_creation: Date;

  @UpdateDateColumn()
  date_modification: Date;
}
