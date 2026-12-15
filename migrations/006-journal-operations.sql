-- ============================================
-- Migration 006: Journal des operations (audit log)
--  One row per HTTP request handled by the API: who, what, when, result.
--  Request/response bodies and passwords are never stored.
-- Idempotent: safe to run several times.
-- ============================================

CREATE TABLE IF NOT EXISTS journal_operations (
  code BIGSERIAL PRIMARY KEY,
  date_operation TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  adresse_ip VARCHAR(64),
  code_utilisateur INT REFERENCES utilisateurs(code) ON DELETE SET NULL,
  identifiant VARCHAR(255),            -- username, or the identifier tried on login/register
  methode VARCHAR(10) NOT NULL,        -- GET, POST, PATCH, DELETE...
  url TEXT NOT NULL,                   -- path + query (sensitive values masked)
  statut INT NOT NULL,                 -- HTTP status code
  duree_ms INT,
  taille_reponse INT,
  user_agent TEXT
);

CREATE INDEX IF NOT EXISTS idx_journal_date ON journal_operations (date_operation DESC);
CREATE INDEX IF NOT EXISTS idx_journal_utilisateur ON journal_operations (code_utilisateur);
CREATE INDEX IF NOT EXISTS idx_journal_statut ON journal_operations (statut);
