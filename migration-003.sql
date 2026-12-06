BEGIN;
CREATE TABLE IF NOT EXISTS mf_kwami_interactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES mf_users(id) ON DELETE CASCADE,
  area_slug TEXT NOT NULL REFERENCES mf_kingdom_areas(slug) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('inspect','read','collect','talk','solve')),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mf_kwami_interactions_user_area_idx
  ON mf_kwami_interactions(user_id, area_slug, created_at DESC);
INSERT INTO mf_kingdom_areas(slug,name,description,zone,metadata) VALUES
('observatorio-celeste','Observatório Celeste','Um observatório para estudar constelações, ciclos mágicos e sinais dos Miraculous.','Céu','{"activities":["inspect","read","solve"],"discovery":"mapa-estelar"}'::jsonb),
('lago-das-memorias','Lago das Memórias','Um lago encantado que guarda relatos e lembranças dos Kwamis.','Águas','{"activities":["inspect","read","talk"],"discovery":"eco-das-memorias"}'::jsonb),
('bosque-antigo','Bosque Antigo','Trilhas entre árvores ancestrais, com pequenos enigmas e encontros.','Natureza','{"activities":["inspect","collect","solve"],"discovery":"semente-antiga"}'::jsonb),
('forja-dos-simbolos','Forja dos Símbolos','Um espaço de estudo dos símbolos, suas origens e combinações.','Criação','{"activities":["inspect","read","collect"],"discovery":"fragmento-simbolo"}'::jsonb),
('arquivo-das-geracoes','Arquivo das Gerações','Registros de portadores, histórias e sucessões preservadas.','Conhecimento','{"activities":["read","inspect","solve"],"discovery":"registro-legado"}'::jsonb),
('clareira-dos-encontros','Clareira dos Encontros','Um ponto de convivência para descobrir relações entre diferentes Kwamis.','Comunidade','{"activities":["talk","inspect"],"discovery":"amizade-kwami"}'::jsonb),
('caverna-dos-ecos','Caverna dos Ecos','Galerias subterrâneas com pistas, sons e passagens escondidas.','Subterrâneo','{"activities":["inspect","solve","collect"],"discovery":"cristal-eco"}'::jsonb)
ON CONFLICT(slug) DO NOTHING;
COMMIT;
