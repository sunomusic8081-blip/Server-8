BEGIN;

CREATE TABLE IF NOT EXISTS mf_universe_invitations (
  id TEXT PRIMARY KEY,
  universe_id TEXT NOT NULL REFERENCES mf_universes(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id) ON DELETE CASCADE,
  invited_by TEXT NOT NULL REFERENCES mf_users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS mf_universe_invites_pending_unique ON mf_universe_invitations(universe_id,user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS mf_universe_invites_user_idx ON mf_universe_invitations(user_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS mf_clan_invitations (
  id TEXT PRIMARY KEY,
  clan_id TEXT NOT NULL REFERENCES mf_clans(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id) ON DELETE CASCADE,
  invited_by TEXT NOT NULL REFERENCES mf_users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS mf_clan_invites_pending_unique ON mf_clan_invitations(clan_id,user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS mf_clan_invites_user_idx ON mf_clan_invitations(user_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS mf_theater_invitations (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES mf_theater_stories(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id) ON DELETE CASCADE,
  invited_by TEXT NOT NULL REFERENCES mf_users(id),
  role_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS mf_theater_invites_pending_unique ON mf_theater_invitations(story_id,user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS mf_theater_invites_user_idx ON mf_theater_invitations(user_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS mf_kwami_bonds (
  user_id TEXT NOT NULL REFERENCES mf_users(id) ON DELETE CASCADE,
  kwami_slug TEXT NOT NULL REFERENCES mf_kwami_profiles(slug),
  affinity SMALLINT NOT NULL DEFAULT 0 CHECK (affinity BETWEEN 0 AND 100),
  interaction_count INTEGER NOT NULL DEFAULT 0 CHECK (interaction_count >= 0),
  state JSONB NOT NULL DEFAULT '{}'::jsonb,
  first_interaction_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_interaction_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(user_id,kwami_slug)
);

COMMIT;
