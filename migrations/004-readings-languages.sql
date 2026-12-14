-- ============================================
-- Migration 004: daily readings in several languages (fr = AELF, en = public-domain Bible)
-- Idempotent.
-- ============================================
ALTER TABLE lectures_du_jour ADD COLUMN IF NOT EXISTS langue VARCHAR(5) NOT NULL DEFAULT 'fr';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lectures_du_jour_date_lecture_zone_key') THEN
    ALTER TABLE lectures_du_jour DROP CONSTRAINT lectures_du_jour_date_lecture_zone_key;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lectures_du_jour_date_zone_langue_key') THEN
    ALTER TABLE lectures_du_jour
      ADD CONSTRAINT lectures_du_jour_date_zone_langue_key UNIQUE (date_lecture, zone, langue);
  END IF;
END $$;

-- Number of readings whose English text could not be resolved (0 = complete)
ALTER TABLE lectures_du_jour ADD COLUMN IF NOT EXISTS textes_manquants INT NOT NULL DEFAULT 0;
