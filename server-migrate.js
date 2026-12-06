const fs = require('node:fs/promises');
const path = require('node:path');

// Carrega o pool apenas quando a migração real for executada.
function getPool() {
  return require('./server-db').pool;
}

/**
 * Obtém o tipo PostgreSQL real de mf_users.id. Bancos existentes podem ter
 * sido criados por versões anteriores com UUID, TEXT ou outro tipo válido.
 */
async function getUserIdType(db) {
  const result = await db.query(`
    SELECT format_type(a.atttypid, a.atttypmod) AS data_type
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = current_schema()
       AND c.relname = 'mf_users'
       AND a.attname = 'id'
       AND a.attnum > 0
       AND NOT a.attisdropped
     LIMIT 1
  `);
  const type = result.rows[0]?.data_type;
  if (!type) throw new Error('Não foi possível identificar o tipo de mf_users.id.');
  return type;
}

/**
 * Compatibilidade aditiva para bancos antigos. controller_user_id usa
 * exatamente o tipo de mf_users.id, requisito do PostgreSQL para a FK.
 * Se a coluna já existir com outro tipo, tenta convertê-la sem descartar dados.
 */
async function ensureLegacyCompatibility(db) {
  const result = await db.query("SELECT to_regclass('mf_users') AS table_name");
  if (!result.rows[0]?.table_name) return false;

  await db.query('ALTER TABLE mf_users ADD COLUMN IF NOT EXISTS miraculous_slug TEXT');
  const userIdType = await getUserIdType(db);
  const columnResult = await db.query(`
    SELECT format_type(a.atttypid, a.atttypmod) AS data_type
      FROM pg_attribute a
     WHERE a.attrelid = 'mf_users'::regclass
       AND a.attname = 'controller_user_id'
       AND a.attnum > 0
       AND NOT a.attisdropped
     LIMIT 1
  `);
  const controllerType = columnResult.rows[0]?.data_type;
  if (!controllerType) {
    await db.query(`ALTER TABLE mf_users ADD COLUMN controller_user_id ${userIdType}`);
  } else if (controllerType !== userIdType) {
    await db.query(`ALTER TABLE mf_users ALTER COLUMN controller_user_id TYPE ${userIdType} USING NULLIF(controller_user_id::text, '')::${userIdType}`);
  }

  const fkResult = await db.query(`
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'mf_users'::regclass
       AND conname = 'mf_users_controller_user_id_fkey'
  `);
  if (!fkResult.rowCount) {
    await db.query(`ALTER TABLE mf_users ADD CONSTRAINT mf_users_controller_user_id_fkey FOREIGN KEY (controller_user_id) REFERENCES mf_users(id)`);
  }
  console.log(`[migration] Compatibilidade mf_users verificada (miraculous_slug, controller_user_id ${userIdType}).`);
  return true;
}

function adaptUserReferenceTypes(sql, userIdType) {
  if (!userIdType || !/^[a-zA-Z0-9_(), ]+$/.test(userIdType)) throw new Error('Tipo PostgreSQL de mf_users.id inválido.');
  return sql.replace(/\bTEXT(?=\s+(?:(?:NOT\s+NULL|PRIMARY\s+KEY)\s+)*REFERENCES\s+mf_users\s*\(\s*id\s*\))/gi, userIdType);
}

async function migrate(db = getPool()) {
  await ensureLegacyCompatibility(db);
  await db.query(`CREATE TABLE IF NOT EXISTS mf_schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  const files = (await fs.readdir(__dirname))
    .filter(name => /^migration-\d{3}\.sql$/.test(name))
    .sort((a,b) => a.localeCompare(b));
  for (const name of files) {
    const existing = await db.query('SELECT name FROM mf_schema_migrations WHERE name=$1', [name]);
    if (existing.rowCount) {
      console.log(`[migration] ${name} já aplicada; ignorando.`);
      continue;
    }
    let sql = await fs.readFile(path.join(__dirname, name), 'utf8');
    // Bases antigas podem usar UUID em mf_users.id; novas instalações usam TEXT.
    // Ajusta apenas os tipos das colunas que referenciam mf_users(id), sem tocar
    // em IDs de mídia, publicações, lives ou outros relacionamentos.
    const userTable = await db.query("SELECT to_regclass('mf_users') AS table_name");
    const userIdType = userTable.rows[0]?.table_name ? await getUserIdType(db) : 'TEXT';
    sql = adaptUserReferenceTypes(sql, userIdType);
    await db.query(sql);
    await db.query('INSERT INTO mf_schema_migrations(name) VALUES($1) ON CONFLICT(name) DO NOTHING', [name]);
    console.log(`[migration] ${name} aplicada.`);
  }
}

module.exports = { migrate, ensureLegacyCompatibility, getUserIdType, adaptUserReferenceTypes };
