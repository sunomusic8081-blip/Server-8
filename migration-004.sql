-- Compatibilidade aditiva com bancos Neon criados por versões anteriores.
-- O tipo de controller_user_id é derivado do tipo real de mf_users.id.
-- Nenhum registro é removido ou substituído.
DO $migration$
DECLARE
  user_id_type TEXT;
  controller_type TEXT;
BEGIN
  IF to_regclass('mf_users') IS NULL THEN
    RETURN;
  END IF;

  ALTER TABLE mf_users ADD COLUMN IF NOT EXISTS miraculous_slug TEXT;

  SELECT format_type(a.atttypid, a.atttypmod)
    INTO user_id_type
    FROM pg_attribute a
   WHERE a.attrelid = 'mf_users'::regclass
     AND a.attname = 'id'
     AND a.attnum > 0
     AND NOT a.attisdropped;

  IF user_id_type IS NULL THEN
    RAISE EXCEPTION 'Não foi possível identificar o tipo de mf_users.id';
  END IF;

  SELECT format_type(a.atttypid, a.atttypmod)
    INTO controller_type
    FROM pg_attribute a
   WHERE a.attrelid = 'mf_users'::regclass
     AND a.attname = 'controller_user_id'
     AND a.attnum > 0
     AND NOT a.attisdropped;

  IF controller_type IS NULL THEN
    EXECUTE format('ALTER TABLE mf_users ADD COLUMN controller_user_id %s', user_id_type);
  ELSIF controller_type <> user_id_type THEN
    EXECUTE format(
      'ALTER TABLE mf_users ALTER COLUMN controller_user_id TYPE %s USING NULLIF(controller_user_id::text, '''')::%s',
      user_id_type, user_id_type
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'mf_users'::regclass
       AND conname = 'mf_users_controller_user_id_fkey'
  ) THEN
    ALTER TABLE mf_users
      ADD CONSTRAINT mf_users_controller_user_id_fkey
      FOREIGN KEY (controller_user_id) REFERENCES mf_users(id);
  END IF;
END
$migration$;
