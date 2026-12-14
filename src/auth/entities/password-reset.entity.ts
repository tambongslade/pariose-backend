import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('reinitialisation_mot_de_passe')
export class PasswordReset {
  @PrimaryGeneratedColumn()
  code: number;

  @Column()
  code_utilisateur: number;

  @Column()
  code_hash: string;

  @Column({ type: 'varchar' })
  canal: 'EMAIL' | 'SMS';

  @Column()
  destination: string;

  @Column({ default: 0 })
  tentatives: number;

  @Column({ type: 'timestamp' })
  date_expiration: Date;

  @Column({ type: 'timestamp', nullable: true })
  date_utilisation: Date | null;

  @CreateDateColumn()
  date_creation: Date;
}
