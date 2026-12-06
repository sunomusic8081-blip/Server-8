'use strict';

const USERNAME_RE = /^[a-z0-9_.]{3,24}$/;
const MIRACODE_RE = /^MF-[0-9]{6}$/i;

function normalizeUsername(value) {
  return String(value ?? '').trim().toLowerCase();
}

function validateRegistration({ username, displayName, password } = {}) {
  const cleanUsername = normalizeUsername(username);
  const cleanName = String(displayName ?? '').trim();
  if (!USERNAME_RE.test(cleanUsername)) {
    return { ok: false, error: 'O nome de usuário deve ter 3–24 caracteres: letras, números, ponto ou underline.' };
  }
  if (cleanName.length < 2 || cleanName.length > 50) {
    return { ok: false, error: 'O nome de exibição deve ter entre 2 e 50 caracteres.' };
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return { ok: false, error: 'A senha precisa ter entre 8 e 128 caracteres.' };
  }
  return { ok: true, username: cleanUsername, displayName: cleanName };
}

function validateLogin({ login, password } = {}) {
  const identity = String(login ?? '').trim();
  if (!identity || typeof password !== 'string' || !password) {
    return { ok: false, error: 'Informe seu nome de usuário ou MiraCode e sua senha.' };
  }
  if (identity.includes('@')) {
    return { ok: false, error: 'O login não utiliza e-mail. Informe seu nome de usuário ou MiraCode.' };
  }
  const normalized = identity.toLowerCase();
  if (!USERNAME_RE.test(normalized) && !MIRACODE_RE.test(identity)) {
    return { ok: false, error: 'Informe um nome de usuário ou MiraCode válido.' };
  }
  if (password.length > 128) {
    return { ok: false, error: 'Senha inválida.' };
  }
  return { ok: true, identity: normalized };
}

module.exports = { normalizeUsername, validateRegistration, validateLogin };
