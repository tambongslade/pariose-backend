import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

export const READING_LANGUAGES = ['fr', 'en'] as const;
export type ReadingLanguage = (typeof READING_LANGUAGES)[number];

@Entity('lectures_du_jour')
@Unique(['date_lecture', 'zone', 'langue'])
export class DailyReading {
  @PrimaryGeneratedColumn()
  code: number;

  /** YYYY-MM-DD */
  @Column({ type: 'date' })
  date_lecture: string;

  @Column({ default: 'afrique' })
  zone: string;

  /** 'fr' (AELF) or 'en' (public-domain Bible, built from the AELF references) */
  @Column({ type: 'varchar', default: 'fr' })
  langue: ReadingLanguage;

  /** English only: readings whose text could not be resolved */
  @Column({ default: 0 })
  textes_manquants: number;

  /** Liturgical information from AELF (couleur, temps_liturgique, fete, ligne1…). */
  @Column({ type: 'jsonb', nullable: true })
  informations: Record<string, any> | null;

  /** AELF "messes" array: [{ nom, lectures: [{ type, titre, ref, contenu, refrain_psalmique, … }] }]. */
  @Column({ type: 'jsonb' })
  messes: any[];

  @Column({ default: 'AELF' })
  source: string;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  date_recuperation: Date;
}
