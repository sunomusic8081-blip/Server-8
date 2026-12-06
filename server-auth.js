const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const { query } = require('./server-db');
const config = require('./server-config').loadConfig();

function newId() { return crypto.randomUUID(); }
function hashValue(value) { return crypto.createHash('sha256').update(String(value)).digest('hex'); }
async function issueSession(user) {
  const sid = newId();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await query('INSERT INTO mf_sessions(id,user_id,expires_at) VALUES($1,$2,$3)', [sid,user.id,expiresAt]);
  const token = jwt.sign({ sub:user.id, sid }, config.jwtSecret, { expiresIn:'7d', issuer:'mirafriends' });
  return { token, expiresAt };
}
async function authRequired(req,res,next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) return res.status(401).json({error:'Autenticação necessária.'});
    const payload = jwt.verify(token, config.jwtSecret, {issuer:'mirafriends'});
    const result = await query(`SELECT u.id,u.username,u.display_name,u.miracode,u.bio,u.avatar_media_id,u.miraculous_slug,u.holder_name,u.account_type,u.controller_user_id,u.account_status,u.visibility,u.is_official,u.is_admin,u.preferences,u.created_at,
      EXISTS(SELECT 1 FROM mf_bans b WHERE b.user_id=u.id AND b.revoked_at IS NULL AND (b.expires_at IS NULL OR b.expires_at>NOW())) AS is_banned
      FROM mf_users u JOIN mf_sessions s ON s.user_id=u.id
      WHERE u.id=$1 AND s.id=$2 AND s.revoked_at IS NULL AND s.expires_at>NOW() AND u.deleted_at IS NULL`, [payload.sub,payload.sid]);
    if (!result.rowCount) return res.status(401).json({error:'Sessão inválida ou expirada.'});
    const user = result.rows[0];
    if (user.is_banned) return res.status(403).json({error:'Esta conta está temporariamente impedida de acessar o MiraFriends.'});
    if (user.account_type === 'sentimonster') return res.status(403).json({error:'Perfis sentimonstros não possuem login independente.'});
    if (user.account_status === 'paused' && !['/account/resume','/account/settings','/auth/logout','/me'].includes(req.path)) {
      return res.status(423).json({error:'Sua conta está pausada. Acesse Configurações para reativá-la.'});
    }
    req.user = user;
    req.sessionId = payload.sid;
    next();
  } catch (err) {
    return res.status(401).json({error:'Token inválido ou expirado.'});
  }
}
function requireAdmin(req,res,next) {
  if (!req.user?.is_admin) return res.status(403).json({error:'Acesso reservado à equipe administrativa.'});
  next();
}
async function profileContext(req,res,next) {
  try {
    const profileId = req.headers['x-mira-profile-id'];
    if (!profileId) { req.profileUserId=req.user.id; return next(); }
    const result = await query(`SELECT id,username,display_name,miracode,account_type,miraculous_slug,controller_user_id,account_status,visibility
      FROM mf_users WHERE id=$1 AND controller_user_id=$2 AND account_type='sentimonster' AND deleted_at IS NULL`, [profileId,req.user.id]);
    if (!result.rowCount || result.rows[0].account_status!=='active') return res.status(403).json({error:'Este perfil sentimonstro não está disponível para sua conta.'});
    req.activeProfile = result.rows[0];
    req.profileUserId = result.rows[0].id;
    next();
  } catch (err) { next(err); }
}
module.exports = { newId, hashValue, issueSession, authRequired, requireAdmin, profileContext };
