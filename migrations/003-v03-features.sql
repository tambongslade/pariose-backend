-- ============================================
-- Migration 003: V0.3 features
--  - Email on utilisateurs (login by email)
--  - Password reset codes (email / SMS)
--  - AELF daily readings cache
--  - Paid subscriptions (plans, extended abonnement, payments)
--  - Mass intention form fields
--  - Synced favorites
-- Idempotent: safe to run several times.
-- ============================================

-- 1. Utilisateurs: email ------------------------------------------------
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS email VARCHAR(255);
CREATE UNIQUE INDEX IF NOT EXISTS idx_utilisateurs_email_unique
  ON utilisateurs (LOWER(email)) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_utilisateurs_contact_1 ON utilisateurs (contact_1);

-- 2. Password reset codes ------------------------------------------------
CREATE TABLE IF NOT EXISTS reinitialisation_mot_de_passe (
  code SERIAL PRIMARY KEY,
  code_utilisateur INT NOT NULL REFERENCES utilisateurs(code) ON DELETE CASCADE,
  code_hash VARCHAR(255) NOT NULL,
  canal VARCHAR(10) NOT NULL,              -- EMAIL | SMS
  destination VARCHAR(255) NOT NULL,
  tentatives INT NOT NULL DEFAULT 0,
  date_expiration TIMESTAMP NOT NULL,
  date_utilisation TIMESTAMP,
  date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_reset_utilisateur ON reinitialisation_mot_de_passe (code_utilisateur);

-- 3. AELF daily readings (monthly prefetch cache) -------------------------
CREATE TABLE IF NOT EXISTS lectures_du_jour (
  code SERIAL PRIMARY KEY,
  date_lecture DATE NOT NULL,
  zone VARCHAR(50) NOT NULL DEFAULT 'afrique',
  informations JSONB,                       -- liturgical info (couleur, temps, fête…)
  messes JSONB NOT NULL,                    -- list of masses with their readings
  source VARCHAR(50) NOT NULL DEFAULT 'AELF',
  date_recuperation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (date_lecture, zone)
);

-- 4. Subscription plans ----------------------------------------------------
CREATE TABLE IF NOT EXISTS formules_abonnement (
  code SERIAL PRIMARY KEY,
  code_formule VARCHAR(30) UNIQUE NOT NULL, -- HEBDOMADAIRE | MENSUEL | ANNUEL
  libelle VARCHAR(255) NOT NULL,
  description TEXT,
  duree_jours INT NOT NULL,
  montant NUMERIC(10,2) NOT NULL,
  devise VARCHAR(10) NOT NULL DEFAULT 'XAF',
  ordre INT NOT NULL DEFAULT 0,
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  date_modification TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO formules_abonnement (code_formule, libelle, description, duree_jours, montant, ordre) VALUES
  ('HEBDOMADAIRE', 'Hebdomadaire', 'Accès aux communiqués pendant 7 jours', 7, 500, 1),
  ('MENSUEL',      'Mensuel',      'Accès aux communiqués pendant 30 jours', 30, 1500, 2),
  ('ANNUEL',       'Annuel',       'Accès aux communiqués pendant 365 jours', 365, 15000, 3)
ON CONFLICT (code_formule) DO NOTHING;

-- 5. Extended abonnement_unite_ecclesiale ----------------------------------
ALTER TABLE abonnement_unite_ecclesiale ADD COLUMN IF NOT EXISTS code_formule INT REFERENCES formules_abonnement(code) ON DELETE SET NULL;
ALTER TABLE abonnement_unite_ecclesiale ADD COLUMN IF NOT EXISTS statut VARCHAR(20) NOT NULL DEFAULT 'GRATUIT'; -- GRATUIT | ACTIF | EXPIRE | ANNULE
ALTER TABLE abonnement_unite_ecclesiale ADD COLUMN IF NOT EXISTS date_debut TIMESTAMP;
ALTER TABLE abonnement_unite_ecclesiale ADD COLUMN IF NOT EXISTS date_fin TIMESTAMP;
ALTER TABLE abonnement_unite_ecclesiale ADD COLUMN IF NOT EXISTS date_modification TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX IF NOT EXISTS idx_abonnement_utilisateur ON abonnement_unite_ecclesiale (code_utilisateur);

-- 6. Mass intentions: public form fields -----------------------------------
ALTER TABLE intention_messe ADD COLUMN IF NOT EXISTS nom_demandeur VARCHAR(255);
ALTER TABLE intention_messe ADD COLUMN IF NOT EXISTS contact_demandeur VARCHAR(255);
ALTER TABLE intention_messe ADD COLUMN IF NOT EXISTS type_celebration VARCHAR(30);   -- PROCHAINE | DOMINICALE | NEUVAINE
ALTER TABLE intention_messe ADD COLUMN IF NOT EXISTS code_unite_ecclesiale INT REFERENCES unite_ecclesiale(code) ON DELETE SET NULL;
ALTER TABLE intention_messe ADD COLUMN IF NOT EXISTS statut_paiement VARCHAR(20) NOT NULL DEFAULT 'NON_PAYE'; -- NON_PAYE | EN_ATTENTE | PAYE

-- 7. Payments (MTN MoMo / Orange Money) ------------------------------------
CREATE TABLE IF NOT EXISTS paiements (
  code SERIAL PRIMARY KEY,
  reference UUID UNIQUE NOT NULL,
  objet VARCHAR(20) NOT NULL,              -- ABONNEMENT | INTENTION
  code_utilisateur INT REFERENCES utilisateurs(code) ON DELETE SET NULL,
  code_unite_ecclesiale INT REFERENCES unite_ecclesiale(code) ON DELETE SET NULL,
  code_formule INT REFERENCES formules_abonnement(code) ON DELETE SET NULL,
  code_intention INT REFERENCES intention_messe(code) ON DELETE SET NULL,
  montant NUMERIC(10,2) NOT NULL,
  devise VARCHAR(10) NOT NULL DEFAULT 'XAF',
  operateur VARCHAR(20) NOT NULL,          -- MTN | ORANGE
  telephone VARCHAR(30),
  statut VARCHAR(20) NOT NULL DEFAULT 'EN_ATTENTE', -- EN_ATTENTE | REUSSI | ECHOUE
  reference_operateur VARCHAR(255),
  url_paiement TEXT,
  message TEXT,
  donnees JSONB,
  date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  date_modification TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_paiements_utilisateur ON paiements (code_utilisateur);
CREATE INDEX IF NOT EXISTS idx_paiements_statut ON paiements (statut);

-- 8. Synced favorites ------------------------------------------------------
CREATE TABLE IF NOT EXISTS favoris (
  code SERIAL PRIMARY KEY,
  code_utilisateur INT NOT NULL REFERENCES utilisateurs(code) ON DELETE CASCADE,
  type_contenu VARCHAR(30) NOT NULL,       -- LECTURE | CELEBRATION | CONFESSION | COMMUNIQUE | ACTIVITE | PAROISSE
  reference VARCHAR(255) NOT NULL,
  titre VARCHAR(500),
  donnees JSONB,
  date_creation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (code_utilisateur, type_contenu, reference)
);
