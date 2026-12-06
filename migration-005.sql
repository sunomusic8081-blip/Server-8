BEGIN;

-- Banner independente do wallpaper padrão do Miraculous. Adição sem apagar dados.
ALTER TABLE mf_users ADD COLUMN IF NOT EXISTS banner_media_id TEXT;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'mf_users'::regclass
      AND conname = 'mf_users_banner_media_id_fkey'
  ) THEN
    ALTER TABLE mf_users
      ADD CONSTRAINT mf_users_banner_media_id_fkey
      FOREIGN KEY (banner_media_id) REFERENCES mf_media(id);
  END IF;
END $$;

-- IDs de usuário seguem o tipo já utilizado pelo banco Neon legado (TEXT/UUID etc.).
DO $$
DECLARE
  user_id_type TEXT;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod)
    INTO user_id_type
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = current_schema()
     AND c.relname = 'mf_users'
     AND a.attname = 'id'
     AND a.attnum > 0
     AND NOT a.attisdropped
   LIMIT 1;

  IF user_id_type IS NULL THEN
    RAISE EXCEPTION 'Não foi possível identificar mf_users.id para criar as tabelas de lives.';
  END IF;

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS mf_lives (
      id TEXT PRIMARY KEY,
      host_user_id %s NOT NULL REFERENCES mf_users(id),
      title TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('camera','screen','audio')),
      visibility TEXT NOT NULL DEFAULT 'friends' CHECK (visibility IN ('public','friends')),
      status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live','ended')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ended_at TIMESTAMPTZ
    )
  $ddl$, user_id_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS mf_live_members (
      live_id TEXT NOT NULL REFERENCES mf_lives(id) ON DELETE CASCADE,
      user_id %s NOT NULL REFERENCES mf_users(id),
      role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('host','cohost','viewer')),
      joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      left_at TIMESTAMPTZ,
      PRIMARY KEY (live_id,user_id)
    )
  $ddl$, user_id_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS mf_live_messages (
      id TEXT PRIMARY KEY,
      live_id TEXT NOT NULL REFERENCES mf_lives(id) ON DELETE CASCADE,
      user_id %s NOT NULL REFERENCES mf_users(id),
      content TEXT NOT NULL CHECK (LENGTH(content) BETWEEN 1 AND 500),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, user_id_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS mf_live_reactions (
      id TEXT PRIMARY KEY,
      live_id TEXT NOT NULL REFERENCES mf_lives(id) ON DELETE CASCADE,
      user_id %s NOT NULL REFERENCES mf_users(id),
      reaction TEXT NOT NULL CHECK (reaction IN ('heart','fire','clap','sparkles','laugh')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  $ddl$, user_id_type);

  EXECUTE format($ddl$
    CREATE TABLE IF NOT EXISTS mf_live_collab_requests (
      id TEXT PRIMARY KEY,
      live_id TEXT NOT NULL REFERENCES mf_lives(id) ON DELETE CASCADE,
      user_id %s NOT NULL REFERENCES mf_users(id),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','cancelled')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      responded_at TIMESTAMPTZ
    )
  $ddl$, user_id_type);
END $$;

CREATE INDEX IF NOT EXISTS mf_lives_status_created_idx ON mf_lives(status,created_at DESC);
CREATE INDEX IF NOT EXISTS mf_lives_host_idx ON mf_lives(host_user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS mf_live_members_active_idx ON mf_live_members(live_id,left_at,role);
CREATE INDEX IF NOT EXISTS mf_live_messages_recent_idx ON mf_live_messages(live_id,created_at DESC);
CREATE INDEX IF NOT EXISTS mf_live_reactions_recent_idx ON mf_live_reactions(live_id,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS mf_live_collab_pending_unique_idx
  ON mf_live_collab_requests(live_id,user_id) WHERE status='pending';

COMMIT;
