-- ============================================
-- Migration 007: Journal des modifications (row-level audit)
--  One row per INSERT / UPDATE / DELETE on any application table, written by
--  PostgreSQL triggers, with the values before and after.
--  Who/where comes from session settings the API sets before each write:
--    app.user_code, app.ip, app.request_id  (see src/common/logging/audit-context.ts)
--  The same request id is stored in journal_operations.id_requete, so each
--  HTTP request can be linked to the exact rows it changed.
--  Sensitive columns (password, code_hash) are masked.
-- Idempotent: safe to run several times. Re-run it after adding new tables
-- so they get the audit trigger too.
-- ============================================

ALTER TABLE journal_operations ADD COLUMN IF NOT EXISTS id_requete UUID;
CREATE INDEX IF NOT EXISTS idx_journal_requete ON journal_operations (id_requete);

CREATE TABLE IF NOT EXISTS journal_modifications (
  code BIGSERIAL PRIMARY KEY,
  date_modification TIMESTAMP NOT NULL DEFAULT clock_timestamp(),
  nom_table VARCHAR(100) NOT NULL,
  operation VARCHAR(6) NOT NULL,            -- INSERT | UPDATE | DELETE
  code_ligne TEXT,                          -- value of the row's "code" column, if any
  colonnes_modifiees TEXT[],                -- UPDATE only
  anciennes_valeurs JSONB,                  -- UPDATE / DELETE
  nouvelles_valeurs JSONB,                  -- INSERT / UPDATE
  code_utilisateur INT,                     -- no FK: the user row itself may be deleted
  adresse_ip VARCHAR(64),
  id_requete UUID,                          -- links to journal_operations.id_requete
  utilisateur_bd VARCHAR(100) NOT NULL DEFAULT current_user
);

CREATE INDEX IF NOT EXISTS idx_modif_date ON journal_modifications (date_modification DESC);
CREATE INDEX IF NOT EXISTS idx_modif_table_ligne ON journal_modifications (nom_table, code_ligne);
CREATE INDEX IF NOT EXISTS idx_modif_utilisateur ON journal_modifications (code_utilisateur);
CREATE INDEX IF NOT EXISTS idx_modif_requete ON journal_modifications (id_requete);

CREATE OR REPLACE FUNCTION journaliser_modification() RETURNS TRIGGER AS $$
DECLARE
  v_old JSONB;
  v_new JSONB;
  v_cols TEXT[];
  v_user TEXT := NULLIF(current_setting('app.user_code', true), '');
  v_req  TEXT := NULLIF(current_setting('app.request_id', true), '');
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    v_old := to_jsonb(OLD);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    v_new := to_jsonb(NEW);
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT array_agg(n.key ORDER BY n.key) INTO v_cols
    FROM jsonb_each(v_new) n
    WHERE n.value IS DISTINCT FROM v_old -> n.key;
    IF v_cols IS NULL THEN
      RETURN NULL;  -- nothing actually changed
    END IF;
  END IF;

  -- Never store secrets in clear
  IF v_old ? 'password' THEN v_old := jsonb_set(v_old, '{password}', '"***"'); END IF;
  IF v_new ? 'password' THEN v_new := jsonb_set(v_new, '{password}', '"***"'); END IF;
  IF v_old ? 'code_hash' THEN v_old := jsonb_set(v_old, '{code_hash}', '"***"'); END IF;
  IF v_new ? 'code_hash' THEN v_new := jsonb_set(v_new, '{code_hash}', '"***"'); END IF;

  INSERT INTO journal_modifications
    (nom_table, operation, code_ligne, colonnes_modifiees, anciennes_valeurs, nouvelles_valeurs,
     code_utilisateur, adresse_ip, id_requete)
  VALUES
    (TG_TABLE_NAME, TG_OP, COALESCE(v_new ->> 'code', v_old ->> 'code'), v_cols, v_old, v_new,
     CASE WHEN v_user ~ '^\d+$' THEN v_user::INT END,
     NULLIF(current_setting('app.ip', true), ''),
     CASE WHEN v_req ~ '^[0-9a-fA-F-]{36}$' THEN v_req::UUID END);

  RETURN NULL;  -- AFTER trigger: return value is ignored
END;
$$ LANGUAGE plpgsql;

-- Attach the trigger to every application table (except the journals themselves)
DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      AND table_name NOT IN ('journal_operations', 'journal_modifications')
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_journal_modifications ON public.%I', t.table_name);
    EXECUTE format(
      'CREATE TRIGGER trg_journal_modifications AFTER INSERT OR UPDATE OR DELETE ON public.%I
         FOR EACH ROW EXECUTE FUNCTION journaliser_modification()',
      t.table_name);
  END LOOP;
END $$;
