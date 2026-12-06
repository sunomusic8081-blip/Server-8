const { Pool } = require('pg');
const config = require('./server-config').loadConfig();
const isNeon = /neon\.tech/i.test(config.databaseUrl);
const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: isNeon ? { rejectUnauthorized: false } : undefined,
  max: Number(process.env.PG_POOL_MAX || 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 12000,
  application_name: 'mirafriends-server'
});
pool.on('error', err => console.error('[database] Pool error:', err.message));
async function query(text, params) { return pool.query(text, params); }
async function ping() { const r = await pool.query('SELECT NOW() AS now'); return r.rows[0]; }
module.exports = { pool, query, ping };
