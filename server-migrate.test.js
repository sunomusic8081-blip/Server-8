'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ensureLegacyCompatibility, adaptUserReferenceTypes } = require('./server-migrate');

test('banco antigo cria controller_user_id com o tipo real de mf_users.id', async () => {
  const calls = [];
  const fakeDb = {
    async query(sql) {
      calls.push(sql);
      if (sql.includes('to_regclass')) return { rows: [{ table_name: 'mf_users' }], rowCount: 1 };
      if (sql.includes("a.attname = 'id'")) return { rows: [{ data_type: 'uuid' }], rowCount: 1 };
      if (sql.includes("a.attname = 'controller_user_id'")) return { rows: [], rowCount: 0 };
      if (sql.includes('pg_constraint')) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 0 };
    }
  };
  assert.equal(await ensureLegacyCompatibility(fakeDb), true);
  assert.ok(calls.some(sql => /ADD COLUMN controller_user_id uuid/i.test(sql)));
  assert.ok(calls.some(sql => /FOREIGN KEY \(controller_user_id\) REFERENCES mf_users\(id\)/i.test(sql)));
  assert.ok(!calls.some(sql => /controller_user_id TEXT REFERENCES/i.test(sql)));
});

test('banco antigo com controller_user_id incompatível converte a coluna sem descartá-la', async () => {
  const calls = [];
  const fakeDb = {
    async query(sql) {
      calls.push(sql);
      if (sql.includes('to_regclass')) return { rows: [{ table_name: 'mf_users' }], rowCount: 1 };
      if (sql.includes("a.attname = 'id'")) return { rows: [{ data_type: 'uuid' }], rowCount: 1 };
      if (sql.includes("a.attname = 'controller_user_id'")) return { rows: [{ data_type: 'text' }], rowCount: 1 };
      if (sql.includes('pg_constraint')) return { rows: [{ '?column?': 1 }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    }
  };
  await ensureLegacyCompatibility(fakeDb);
  assert.ok(calls.some(sql => /ALTER COLUMN controller_user_id TYPE uuid USING NULLIF\(controller_user_id::text/i.test(sql)));
});

test('primeira instalação não tenta alterar tabela mf_users inexistente', async () => {
  const calls = [];
  const fakeDb = {
    async query(sql) {
      calls.push(sql);
      return { rows: [{ table_name: null }], rowCount: 0 };
    }
  };
  assert.equal(await ensureLegacyCompatibility(fakeDb), false);
  assert.equal(calls.length, 1);
});

test('migração 004 é aditiva, usa tipo dinâmico e não apaga dados', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'migration-004.sql'), 'utf8');
  assert.match(sql, /format_type\(a\.atttypid, a\.atttypmod\)/i);
  assert.match(sql, /ADD COLUMN controller_user_id %s/i);
  assert.match(sql, /FOREIGN KEY \(controller_user_id\) REFERENCES mf_users\(id\)/i);
  assert.doesNotMatch(sql, /\bDROP\s+(TABLE|SCHEMA|DATABASE)\b/i);
});


test('migrations adaptam as 49+ referências de usuário de TEXT para UUID em bancos antigos', () => {
  const sql = fs.readFileSync(path.join(__dirname, 'migration-001.sql'), 'utf8');
  const adapted = adaptUserReferenceTypes(sql, 'uuid');
  assert.match(adapted, /user_id uuid NOT NULL REFERENCES mf_users\(id\)/i);
  assert.match(adapted, /controller_user_id uuid REFERENCES mf_users\(id\)/i);
  assert.doesNotMatch(adapted, /TEXT\s+(?:(?:NOT\s+NULL|PRIMARY\s+KEY)\s+)*REFERENCES\s+mf_users\s*\(\s*id\s*\)/i);
  assert.match(adapted, /media_id TEXT/);
});

test('migração de banner e rotas de atualização do perfil estão presentes', () => {
  const migration = fs.readFileSync(path.join(__dirname, 'migration-005.sql'), 'utf8');
  const auth = fs.readFileSync(path.join(__dirname, 'server-routes-auth.js'), 'utf8');
  const social = fs.readFileSync(path.join(__dirname, 'server-routes-social.js'), 'utf8');
  assert.match(migration, /ADD COLUMN IF NOT EXISTS banner_media_id TEXT/i);
  assert.match(auth, /bannerMediaId/);
  assert.match(auth, /banner_url/);
  assert.match(social, /banner_url/);
});

test('rotas de lives estão montadas e a tabela de interações coincide com a migration 003', () => {
  const app = fs.readFileSync(path.join(__dirname, 'server-api.js'), 'utf8');
  const modules = fs.readFileSync(path.join(__dirname, 'server-routes-modules.js'), 'utf8');
  const live = fs.readFileSync(path.join(__dirname, 'server-routes-live.js'), 'utf8');
  const migration = fs.readFileSync(path.join(__dirname, 'migration-003.sql'), 'utf8');
  assert.match(app, /app\.use\('\/api',liveRoutes\)/);
  assert.match(live, /router\.post\('\/lives\/:id\/join'/);
  assert.match(modules, /FROM mf_kwami_interactions/);
  assert.match(modules, /INSERT INTO mf_kwami_interactions/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS mf_kwami_interactions/);
  assert.doesNotMatch(modules, /mf_kingdom_interactions/);
});
