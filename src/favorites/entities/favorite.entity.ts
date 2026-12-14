import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

export const FAVORITE_TYPES = [
  'LECTURE',
  'CELEBRATION',
  'CONFESSION',
  'COMMUNIQUE',
  'ACTIVITE',
  'PAROISSE',
] as const;
export type FavoriteType = (typeof FAVORITE_TYPES)[number];

@Entity('favoris')
@Unique(['code_utilisateur', 'type_contenu', 'reference'])
export class Favorite {
  @PrimaryGeneratedColumn()
  code: number;

  @Column()
  code_utilisateur: number;

  @Column({ type: 'varchar' })
  type_contenu: FavoriteType;

  /** Id of the item (or date YYYY-MM-DD for a reading) */
  @Column()
  reference: string;

  @Column({ nullable: true })
  titre: string;

  /** Small snapshot so the favorites list renders offline (subtitle, date…) */
  @Column({ type: 'jsonb', nullable: true })
  donnees: Record<string, any> | null;

  @CreateDateColumn()
  date_creation: Date;
}
