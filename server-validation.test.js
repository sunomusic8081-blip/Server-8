'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { normalizeUsername, validateRegistration, validateLogin } = require('./server-validation');

const root = __dirname;

test('normaliza nome de usuário sem alterar MiraCode', () => {
  assert.equal(normalizeUsername('  KennEdY_01  '), 'kennedy_01');
});

test('cadastro exige username, nome de exibição e senha, não e-mail', () => {
  assert.deepEqual(validateRegistration({ username: 'Kennedy_01', displayName: 'Kennedy', password: 'senha-segura' }), {
    ok: true, username: 'kennedy_01', displayName: 'Kennedy'
  });
});

test('cadastro rejeita usuário fora do padrão', () => {
  assert.equal(validateRegistration({ username: 'x', displayName: 'Pessoa', password: 'senha-segura' }).ok, false);
});

test('cadastro rejeita senha curta ou excessivamente longa', () => {
  assert.equal(validateRegistration({ username: 'pessoa', displayName: 'Pessoa', password: '1234567' }).ok, false);
  assert.equal(validateRegistration({ username: 'pessoa', displayName: 'Pessoa', password: 'x'.repeat(129) }).ok, false);
});

test('login aceita usuário ou MiraCode', () => {
  assert.equal(validateLogin({ login: 'Pessoa_1', password: '12345678' }).ok, true);
  assert.equal(validateLogin({ login: 'MF-123456', password: '12345678' }).ok, true);
});

test('login rejeita e-mail explicitamente', () => {
  const result = validateLogin({ login: 'pessoa@example.com', password: '12345678' });
  assert.equal(result.ok, false);
  assert.match(result.error, /não utiliza e-mail/i);
});

test('migração não contém comandos destrutivos e mantém namespace mf_', () => {
  const sql = fs.readFileSync(path.join(root, 'migration-001.sql'), 'utf8');
  assert.doesNotMatch(sql, /\bDROP\s+(TABLE|SCHEMA|DATABASE)\b/i);
  for (const table of ['mf_users', 'mf_sessions', 'mf_posts', 'mf_messages', 'mf_universes', 'mf_theater_stories', 'mf_clans', 'mf_legacy_transfers', 'mf_kwami_profiles', 'mf_admin_settings']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`));
  }
});

test('rota de exclusão importa a rotina de limpeza transacional', () => {
  const source = fs.readFileSync(path.join(root, 'server-routes-auth.js'), 'utf8');
  assert.match(source, /const \{ purgeUser \} = require\('\.\/server-utils'\)/);
  assert.match(source, /await purgeUser\(client,req\.user\.id\)/);
});

test('servidor não depende de SMTP/nodemailer', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const config = fs.readFileSync(path.join(root, 'server-config.js'), 'utf8');
  assert.equal(packageJson.dependencies.nodemailer, undefined);
  assert.doesNotMatch(config, /SMTP_|smtpHost|smtpPassword/);
});

test('rotas dos sistemas especiais estão declaradas no backend', () => {
  const modules = fs.readFileSync(path.join(root, 'server-routes-modules.js'), 'utf8');
  const admin = fs.readFileSync(path.join(root, 'server-routes-admin.js'), 'utf8');
  const social = fs.readFileSync(path.join(root, 'server-routes-social.js'), 'utf8');
  for (const route of ['/universes', '/universe-invitations/:id/respond', '/theater/stories', '/theater-invitations/:id/respond', '/kingdom/areas', '/kwamis', '/kwamis/:slug/bond', '/ai/mirax/chat', '/ai/kwamis/:slug/chat', '/clans', '/clans/:id/members', '/clans/:id/members/:userId/role', '/clan-invitations/:id/respond', '/legacy/transfers', '/museum/universes']) {
    assert.ok(modules.includes(route), `rota ausente: ${route}`);
  }
  for (const route of ['/admin/bootstrap', '/admin/unlock', '/admin/official-accounts', '/admin/users/:id/ban', '/admin/users/:id/promote', '/admin/badges']) {
    assert.ok(admin.includes(route), `rota administrativa ausente: ${route}`);
  }
  for (const route of ['/social/feed', '/social/posts', '/social/stories', '/social/friends', '/messaging/conversations', '/calls']) {
    assert.ok(social.includes(route), `rota social ausente: ${route}`);
  }
});


test('migração incremental e rotas de convite e vínculo dos Kwamis estão declaradas', () => {
  const runner = fs.readFileSync(path.join(root, 'server-migrate.js'), 'utf8');
  const modules = fs.readFileSync(path.join(root, 'server-routes-modules.js'), 'utf8');
  assert.ok(runner.includes('migration-\\d{3}\\.sql'));
  for (const route of ['/universe-invitations', '/clan-invitations', '/theater-invitations', '/kwamis/:slug/bond']) {
    assert.ok(modules.includes(route), `rota ausente: ${route}`);
  }
});

const sitePath = path.join(root, '..', 'MiraFriends', 'site-app.jsx');
test('o frontend traz três jogos e abre os controles em tela cheia', { skip: !fs.existsSync(sitePath) }, () => {
  const site = fs.readFileSync(sitePath, 'utf8');
  assert.match(site, /Memória dos Kwamis/);
  assert.match(site, /Quiz dos Kwamis/);
  assert.match(site, /Caça aos Símbolos/);
  assert.match(site, /game-fullscreen-overlay/);
  assert.match(site, /Sair do jogo/);
});


test('sinalização de chamadas restringe entrega de ICE aos participantes', () => {
  const social = fs.readFileSync(path.join(root, 'server-routes-social.js'), 'utf8');
  const modules = fs.readFileSync(path.join(root, 'server-routes-modules.js'), 'utf8');
  assert.match(social, /SELECT 1 FROM mf_calls WHERE id=\$1 AND \(caller_id=\$2 OR callee_id=\$2\)/);
  assert.match(modules, /Só é permitido transferir o Miraculous que pertence à sua conta/);
});

test('cadastro, login e documentação não solicitam endereço de e-mail', () => {
  const auth = fs.readFileSync(path.join(root, 'server-routes-auth.js'), 'utf8');
  const api = fs.readFileSync(path.join(root, 'API.md'), 'utf8');
  assert.doesNotMatch(auth, /LOWER\(email\)|password\/forgot|password\/reset|nodemailer/);
  assert.match(auth, /INSERT INTO mf_users\(id,username,password_hash,display_name,miracode\)/);
  assert.match(api, /login por username ou MiraCode/);
  assert.doesNotMatch(api, /SMTP|password\/forgot/);
});

test('Reino dos Kwamis possui interações persistentes e histórico de descobertas', async () => {
  const fs = require('node:fs');
  const routes = fs.readFileSync(require.resolve('./server-routes-modules'), 'utf8');
  const migration = fs.readFileSync(require.resolve('./migration-003.sql'), 'utf8');
  assert.match(routes, /\/kingdom\/areas\/:slug\/interactions/);
  assert.match(routes, /\/kingdom\/discoveries/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS mf_kwami_interactions/);
  assert.match(migration, /ON CONFLICT\(slug\) DO NOTHING/);
});

test('Multiverso permite edição exclusiva pelo criador e saída segura de membros', () => {
  const fs = require('node:fs');
  const routes = fs.readFileSync(require.resolve('./server-routes-modules'), 'utf8');
  assert.match(routes, /router\.patch\('\/universes\/:id'/);
  assert.match(routes, /Somente a pessoa criadora pode editar este universo/);
  assert.match(routes, /universes\/:id\/members\/me/);
});

test('Teatro permite editar e excluir capítulos apenas para direção e roteiristas', () => {
  const fs = require('node:fs');
  const routes = fs.readFileSync(require.resolve('./server-routes-modules'), 'utf8');
  assert.match(routes, /theater\/stories\/:id\/chapters\/:chapterId/);
  assert.match(routes, /Somente direção e roteiristas podem editar capítulos/);
  assert.match(routes, /Somente direção e roteiristas podem excluir capítulos/);
});
