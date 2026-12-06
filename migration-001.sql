BEGIN;
CREATE TABLE IF NOT EXISTS mf_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT,
  display_name TEXT NOT NULL,
  miracode TEXT NOT NULL UNIQUE,
  bio TEXT NOT NULL DEFAULT '',
  avatar_media_id TEXT,
  miraculous_slug TEXT,
  holder_name TEXT,
  account_type TEXT NOT NULL DEFAULT 'human' CHECK (account_type IN ('human','sentimonster','official')),
  controller_user_id TEXT REFERENCES mf_users(id),
  account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active','paused','deleted')),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','private','hidden')),
  is_official BOOLEAN NOT NULL DEFAULT FALSE,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS mf_users_username_lower_idx ON mf_users (LOWER(username));
CREATE INDEX IF NOT EXISTS mf_users_miraculous_idx ON mf_users (miraculous_slug);
CREATE INDEX IF NOT EXISTS mf_users_controller_idx ON mf_users (controller_user_id);

CREATE TABLE IF NOT EXISTS mf_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mf_sessions_user_idx ON mf_sessions(user_id);

CREATE TABLE IF NOT EXISTS mf_password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mf_media (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES mf_users(id),
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mf_media_owner_idx ON mf_media(owner_id);

CREATE TABLE IF NOT EXISTS mf_friendships (
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL REFERENCES mf_users(id),
  addressee_id TEXT NOT NULL REFERENCES mf_users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(requester_id, addressee_id),
  CHECK(requester_id <> addressee_id)
);
CREATE TABLE IF NOT EXISTS mf_blocks (
  blocker_id TEXT NOT NULL REFERENCES mf_users(id),
  blocked_id TEXT NOT NULL REFERENCES mf_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(blocker_id, blocked_id),
  CHECK(blocker_id <> blocked_id)
);

CREATE TABLE IF NOT EXISTS mf_posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  content TEXT NOT NULL DEFAULT '',
  media_id TEXT REFERENCES mf_media(id),
  shared_post_id TEXT REFERENCES mf_posts(id),
  kind TEXT NOT NULL DEFAULT 'post' CHECK (kind IN ('post','image','video','reel')),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','friends','private')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (LENGTH(content) <= 10000)
);
CREATE INDEX IF NOT EXISTS mf_posts_feed_idx ON mf_posts(created_at DESC);
CREATE INDEX IF NOT EXISTS mf_posts_user_idx ON mf_posts(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS mf_post_likes (
  post_id TEXT NOT NULL REFERENCES mf_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(post_id,user_id)
);
CREATE TABLE IF NOT EXISTS mf_comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES mf_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  parent_id TEXT REFERENCES mf_comments(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mf_comments_post_idx ON mf_comments(post_id,created_at);
CREATE TABLE IF NOT EXISTS mf_stories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  content TEXT NOT NULL DEFAULT '',
  media_id TEXT REFERENCES mf_media(id),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','friends','private')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);
CREATE INDEX IF NOT EXISTS mf_stories_active_idx ON mf_stories(expires_at DESC);
CREATE TABLE IF NOT EXISTS mf_story_views (
  story_id TEXT NOT NULL REFERENCES mf_stories(id) ON DELETE CASCADE,
  viewer_id TEXT NOT NULL REFERENCES mf_users(id),
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(story_id,viewer_id)
);
CREATE TABLE IF NOT EXISTS mf_story_likes (
  story_id TEXT NOT NULL REFERENCES mf_stories(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(story_id,user_id)
);
CREATE TABLE IF NOT EXISTS mf_story_replies (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES mf_stories(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mf_mentions (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL REFERENCES mf_users(id),
  target_id TEXT NOT NULL REFERENCES mf_users(id),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('post','comment','story','video')),
  entity_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(actor_id,target_id,entity_type,entity_id)
);
CREATE INDEX IF NOT EXISTS mf_mentions_target_idx ON mf_mentions(target_id,created_at DESC);
CREATE TABLE IF NOT EXISTS mf_post_shares (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES mf_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  caption TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(post_id,user_id)
);

CREATE TABLE IF NOT EXISTS mf_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  actor_id TEXT REFERENCES mf_users(id),
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  entity_type TEXT,
  entity_id TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mf_notifications_user_idx ON mf_notifications(user_id,created_at DESC);

CREATE TABLE IF NOT EXISTS mf_conversations (
  id TEXT PRIMARY KEY,
  title TEXT,
  is_group BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NOT NULL REFERENCES mf_users(id),
  last_message TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS mf_conversation_members (
  conversation_id TEXT NOT NULL REFERENCES mf_conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_read_at TIMESTAMPTZ,
  PRIMARY KEY(conversation_id,user_id)
);
CREATE TABLE IF NOT EXISTS mf_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES mf_conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES mf_users(id),
  content TEXT NOT NULL DEFAULT '',
  media_id TEXT REFERENCES mf_media(id),
  kind TEXT NOT NULL DEFAULT 'text' CHECK (kind IN ('text','image','video','audio','shared')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS mf_messages_conversation_idx ON mf_messages(conversation_id,created_at);
CREATE TABLE IF NOT EXISTS mf_calls (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES mf_conversations(id),
  caller_id TEXT NOT NULL REFERENCES mf_users(id),
  callee_id TEXT NOT NULL REFERENCES mf_users(id),
  kind TEXT NOT NULL CHECK (kind IN ('audio','video')),
  status TEXT NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing','accepted','declined','ended','missed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS mf_universes (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES mf_users(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  story TEXT NOT NULL DEFAULT '',
  rules JSONB NOT NULL DEFAULT '[]'::jsonb,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','private','unlisted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS mf_universe_members (
  universe_id TEXT NOT NULL REFERENCES mf_universes(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','moderator','owner')),
  character_name TEXT,
  miraculous_slug TEXT,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(universe_id,user_id)
);
CREATE TABLE IF NOT EXISTS mf_universe_characters (
  id TEXT PRIMARY KEY,
  universe_id TEXT NOT NULL REFERENCES mf_universes(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES mf_users(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  miraculous_slug TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mf_theater_stories (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES mf_users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','private','unlisted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS mf_theater_members (
  story_id TEXT NOT NULL REFERENCES mf_theater_stories(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  role_name TEXT,
  role TEXT NOT NULL DEFAULT 'actor' CHECK (role IN ('actor','director','writer')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(story_id,user_id)
);
CREATE TABLE IF NOT EXISTS mf_theater_chapters (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES mf_theater_stories(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES mf_users(id),
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  chapter_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mf_clans (
  id TEXT PRIMARY KEY,
  leader_id TEXT NOT NULL REFERENCES mf_users(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  emblem_media_id TEXT REFERENCES mf_media(id),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','private')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS mf_clan_members (
  clan_id TEXT NOT NULL REFERENCES mf_clans(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('leader','admin','member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(clan_id,user_id)
);

CREATE TABLE IF NOT EXISTS mf_legacy_transfers (
  id TEXT PRIMARY KEY,
  from_user_id TEXT NOT NULL REFERENCES mf_users(id),
  to_user_id TEXT NOT NULL REFERENCES mf_users(id),
  miraculous_slug TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','cancelled')),
  from_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  to_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mf_kwami_profiles (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  personality TEXT NOT NULL,
  knowledge TEXT NOT NULL DEFAULT '',
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS mf_ai_threads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  kind TEXT NOT NULL CHECK (kind IN ('mirax','kwami')),
  kwami_slug TEXT REFERENCES mf_kwami_profiles(slug),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS mf_ai_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES mf_ai_threads(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS mf_kingdom_areas (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  zone TEXT NOT NULL DEFAULT 'Reino dos Kwamis',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS mf_kwami_discoveries (
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  area_slug TEXT NOT NULL REFERENCES mf_kingdom_areas(slug),
  visits INTEGER NOT NULL DEFAULT 0,
  first_visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(user_id,area_slug)
);
CREATE TABLE IF NOT EXISTS mf_games_progress (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  game_slug TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mf_games_user_idx ON mf_games_progress(user_id,game_slug,created_at DESC);

CREATE TABLE IF NOT EXISTS mf_badge_definitions (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#9c7be0',
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS mf_user_badges (
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  badge_id TEXT NOT NULL REFERENCES mf_badge_definitions(id),
  assigned_by TEXT NOT NULL REFERENCES mf_users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(user_id,badge_id)
);
CREATE TABLE IF NOT EXISTS mf_official_accounts (
  user_id TEXT PRIMARY KEY REFERENCES mf_users(id),
  character_name TEXT,
  managed_by TEXT NOT NULL REFERENCES mf_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS mf_bans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mf_users(id),
  banned_by TEXT NOT NULL REFERENCES mf_users(id),
  reason TEXT NOT NULL,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mf_bans_user_idx ON mf_bans(user_id,expires_at);
CREATE TABLE IF NOT EXISTS mf_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES mf_users(id),
  target_user_id TEXT REFERENCES mf_users(id),
  target_type TEXT NOT NULL,
  target_id TEXT,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','resolved','dismissed')),
  resolved_by TEXT REFERENCES mf_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS mf_admin_settings (
  id TEXT PRIMARY KEY DEFAULT 'main',
  access_password_hash TEXT,
  updated_by TEXT REFERENCES mf_users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO mf_admin_settings(id) VALUES('main') ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS mf_admin_audit (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL REFERENCES mf_users(id),
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO mf_kwami_profiles(slug,name,personality,knowledge) VALUES
('joaninha','Tikki','Gentil, otimista, paciente e encorajadora.','Kwami associado ao Miraculous da Joaninha.'),
('gato','Plagg','Irônico, brincalhão, relaxado e leal.','Kwami associado ao Miraculous do Gato.'),
('raposa','Trixx','Esperto, curioso, divertido e observador.','Kwami associado ao Miraculous da Raposa.'),
('tartaruga','Wayzz','Calmo, protetor, responsável e ponderado.','Kwami associado ao Miraculous da Tartaruga.'),
('abelha','Pollen','Disciplinada, elegante, direta e dedicada.','Kwami associado ao Miraculous da Abelha.'),
('cavalo','Kaalki','Confiante, expressiva, prática e impaciente com atrasos.','Kwami associado ao Miraculous do Cavalo.'),
('serpente','Sass','Sábio, paciente, sereno e reflexivo.','Kwami associado ao Miraculous da Serpente.'),
('coelho','Fluff','Entusiasmada, acelerada, curiosa e imaginativa.','Kwami associado ao Miraculous do Coelho.'),
('dragao','Longg','Nobre, disciplinado, tranquilo e respeitoso.','Kwami associado ao Miraculous do Dragão.'),
('macaco','Xuppu','Travesso, brincalhão, imprevisível e animado.','Kwami associado ao Miraculous do Macaco.'),
('porco','Daizzi','Afetuoso, sensível, alegre e acolhedor.','Kwami associado ao Miraculous do Porco.'),
('pavao','Duusu','Expressivo, emocional, criativo e intenso.','Kwami associado ao Miraculous do Pavão.'),
('borboleta','Nooroo','Gentil, sensível, cuidadoso e introspectivo.','Kwami associado ao Miraculous da Borboleta.'),
('tigre','Roaar','Corajosa, determinada, vibrante e franca.','Kwami associado ao Miraculous do Tigre.'),
('rato','Mullo','Curioso, inventivo, observador e ágil.','Kwami associado ao Miraculous do Rato.'),
('boi','Stompp','Firme, honesto, paciente e perseverante.','Kwami associado ao Miraculous do Boi.'),
('cabra','Ziggy','Criativo, imaginativo, artístico e curioso.','Kwami associado ao Miraculous da Cabra.'),
('cao','Barkk','Leal, animado, atento e dedicado.','Kwami associado ao Miraculous do Cão.'),
('galo','Orikko','Orgulhoso, articulado, confiante e formal.','Kwami associado ao Miraculous do Galo.')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO mf_kingdom_areas(slug,name,description,zone) VALUES
('portal-das-luzes','Portal das Luzes','Entrada do reino, onde visitantes conhecem os caminhos e regras.','Entrada'),
('jardim-das-essencias','Jardim das Essências','Área de descoberta sobre os elementos e afinidades dos Kwamis.','Jardins'),
('biblioteca-antiga','Biblioteca Antiga','Acervo de conhecimentos e registros sobre Miraculous.','Conhecimento'),
('vale-dos-kwamis','Vale dos Kwamis','Espaço de encontros e descobertas dos pequenos seres mágicos.','Vale'),
('santuario-dos-simbolos','Santuário dos Símbolos','Área dedicada aos símbolos e suas histórias.','Santuário')
ON CONFLICT(slug) DO NOTHING;
INSERT INTO mf_badge_definitions(id,label,color,description) VALUES
('badge-admin','Administrador','#e4c15a','Equipe de administração do MiraFriends.'),
('badge-creator','Criador','#9c7be0','Criador do aplicativo.'),
('badge-influencer','Influencer','#e77fb0','Criador de conteúdo reconhecido.'),
('badge-official','Conta oficial','#70b7da','Conta oficial de personagem ou projeto.'),
('badge-partner','Parceiro','#64c89a','Parceiro oficial da comunidade.')
ON CONFLICT(label) DO NOTHING;
COMMIT;
