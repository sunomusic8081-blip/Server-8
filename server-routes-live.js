'use strict';
const express = require('express');
const { query, pool } = require('./server-db');
const { newId, authRequired } = require('./server-auth');
const cfg = require('./server-config').loadConfig();
const router = express.Router();
const io = () => global.__MIRAFRIENDS_IO__;

async function canViewLive(liveId, userId) {
  const r = await query(`
    SELECT l.id,l.host_user_id,l.title,l.mode,l.visibility,l.status,l.created_at,l.ended_at,
           h.username AS host_username,h.display_name AS host_display_name
      FROM mf_lives l JOIN mf_users h ON h.id=l.host_user_id
     WHERE l.id=$1 AND h.account_status='active' AND h.deleted_at IS NULL
       AND (l.visibility='public' OR l.host_user_id=$2 OR EXISTS (
         SELECT 1 FROM mf_friendships f WHERE f.status='accepted'
          AND ((f.requester_id=$2 AND f.addressee_id=l.host_user_id)
            OR (f.addressee_id=$2 AND f.requester_id=l.host_user_id))
       ))`, [liveId, userId]);
  return r.rows[0] || null;
}
async function getParticipants(liveId) {
  const r = await query(`
    SELECT m.user_id,m.role,m.joined_at,u.username,u.display_name,u.avatar_media_id
      FROM mf_live_members m JOIN mf_users u ON u.id=m.user_id
     WHERE m.live_id=$1 AND m.left_at IS NULL AND u.deleted_at IS NULL
     ORDER BY CASE m.role WHEN 'host' THEN 0 WHEN 'cohost' THEN 1 ELSE 2 END,m.joined_at`, [liveId]);
  return r.rows.map(x => ({ ...x, avatar_url: x.avatar_media_id ? `/api/media/${x.avatar_media_id}` : null, avatar_media_id: undefined }));
}
function emitLive(liveId, event, payload) {
  const socketServer = io();
  if (socketServer) socketServer.to(`live:${liveId}`).emit(event, payload);
}
async function emitParticipants(liveId, action, userId) {
  const participants = await getParticipants(liveId);
  emitLive(liveId, 'live:participants', { liveId, action, userId, participants });
}
async function requireActiveMember(liveId, userId) {
  const r = await query(`SELECT m.role FROM mf_live_members m JOIN mf_lives l ON l.id=m.live_id
    WHERE m.live_id=$1 AND m.user_id=$2 AND m.left_at IS NULL AND l.status='live'`, [liveId, userId]);
  return r.rows[0] || null;
}

router.get('/lives', authRequired, async (req, res, next) => {
  try {
    const r = await query(`
      SELECT l.id,l.title,l.mode,l.visibility,l.created_at,l.host_user_id,
             u.username AS host_username,u.display_name AS host_display_name,
             (SELECT COUNT(*)::int FROM mf_live_members m WHERE m.live_id=l.id AND m.left_at IS NULL) AS participant_count,
             EXISTS(SELECT 1 FROM mf_live_members mine WHERE mine.live_id=l.id AND mine.user_id=$1 AND mine.left_at IS NULL) AS joined_by_me
        FROM mf_lives l JOIN mf_users u ON u.id=l.host_user_id
       WHERE l.status='live' AND u.account_status='active' AND u.deleted_at IS NULL
         AND (l.visibility='public' OR l.host_user_id=$1 OR EXISTS (
           SELECT 1 FROM mf_friendships f WHERE f.status='accepted'
            AND ((f.requester_id=$1 AND f.addressee_id=l.host_user_id)
              OR (f.addressee_id=$1 AND f.requester_id=l.host_user_id))
         ))
       ORDER BY l.created_at DESC LIMIT 50`, [req.user.id]);
    res.json({ items: r.rows });
  } catch (e) { next(e); }
});

router.post('/lives', authRequired, async (req, res, next) => {
  try {
    const title = String(req.body?.title || '').trim().slice(0, 80);
    const mode = ['camera','screen','audio'].includes(req.body?.mode) ? req.body.mode : 'camera';
    const visibility = req.body?.visibility === 'public' ? 'public' : 'friends';
    if (title.length < 3) return res.status(400).json({ error: 'O título da live precisa ter pelo menos 3 caracteres.' });
    const id = newId();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('INSERT INTO mf_lives(id,host_user_id,title,mode,visibility) VALUES($1,$2,$3,$4,$5)', [id, req.user.id, title, mode, visibility]);
      await client.query("INSERT INTO mf_live_members(live_id,user_id,role) VALUES($1,$2,'host')", [id, req.user.id]);
      await client.query('COMMIT');
    } catch (e) {
      if (client) await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally { client?.release(); }
    const live = await canViewLive(id, req.user.id);
    res.status(201).json({ live, role: 'host' });
  } catch (e) { next(e); }
});

router.get('/lives/:id', authRequired, async (req, res, next) => {
  try {
    const live = await canViewLive(req.params.id, req.user.id);
    if (!live) return res.status(404).json({ error: 'Live não encontrada ou indisponível para sua conta.' });
    const participants = await getParticipants(live.id);
    const mine = participants.find(p => p.user_id === req.user.id);
    res.json({ live, role: mine?.role || null, participants });
  } catch (e) { next(e); }
});

router.post('/lives/:id/join', authRequired, async (req, res, next) => {
  let client;
  try {
    const visible = await canViewLive(req.params.id, req.user.id);
    if (!visible || visible.status !== 'live') return res.status(404).json({ error: 'Esta live não está disponível.' });
    client = await pool.connect();
    await client.query('BEGIN');
    const locked = await client.query("SELECT id FROM mf_lives WHERE id=$1 AND status='live' FOR UPDATE", [visible.id]);
    if (!locked.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Esta live já foi encerrada.' });
    }
    const prior = await client.query('SELECT role,left_at FROM mf_live_members WHERE live_id=$1 AND user_id=$2', [visible.id, req.user.id]);
    let joinedNow = false;
    if (!prior.rowCount || prior.rows[0].left_at) {
      const count = await client.query('SELECT COUNT(*)::int AS total FROM mf_live_members WHERE live_id=$1 AND left_at IS NULL', [visible.id]);
      if (count.rows[0].total >= 10) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Esta live atingiu o limite de 10 participantes simultâneos.' });
      }
      await client.query(`INSERT INTO mf_live_members(live_id,user_id,role) VALUES($1,$2,'viewer')
        ON CONFLICT(live_id,user_id) DO UPDATE SET role=CASE WHEN mf_live_members.role IN ('host','cohost') THEN mf_live_members.role ELSE 'viewer' END,joined_at=NOW(),left_at=NULL`, [visible.id, req.user.id]);
      joinedNow = true;
    }
    await client.query('COMMIT');
    if (joinedNow) await emitParticipants(visible.id, 'joined', req.user.id);
    const participants = await getParticipants(visible.id);
    const me = participants.find(p => String(p.user_id) === String(req.user.id));
    const messages = await query(`SELECT m.id,m.user_id,m.content,m.created_at,u.username,u.display_name
      FROM mf_live_messages m JOIN mf_users u ON u.id=m.user_id WHERE m.live_id=$1
      ORDER BY m.created_at DESC LIMIT 50`, [visible.id]);
    res.json({ live: visible, role: me?.role || 'viewer', participants, messages: messages.rows.reverse() });
  } catch (e) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(e);
  } finally { client?.release(); }
});

router.post('/lives/:id/leave', authRequired, async (req, res, next) => {
  try {
    const member = await query('SELECT role FROM mf_live_members WHERE live_id=$1 AND user_id=$2 AND left_at IS NULL', [req.params.id, req.user.id]);
    if (!member.rowCount) return res.json({ ok: true });
    if (member.rows[0].role === 'host') {
      await query("UPDATE mf_lives SET status='ended',ended_at=NOW() WHERE id=$1 AND host_user_id=$2 AND status='live'", [req.params.id, req.user.id]);
      await query('UPDATE mf_live_members SET left_at=NOW() WHERE live_id=$1 AND left_at IS NULL', [req.params.id]);
      emitLive(req.params.id, 'live:ended', { liveId: req.params.id, reason: 'host_left' });
    } else {
      await query('UPDATE mf_live_members SET left_at=NOW() WHERE live_id=$1 AND user_id=$2 AND left_at IS NULL', [req.params.id, req.user.id]);
      await emitParticipants(req.params.id, 'left', req.user.id);
    }
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.post('/lives/:id/end', authRequired, async (req, res, next) => {
  try {
    const r = await query("UPDATE mf_lives SET status='ended',ended_at=NOW() WHERE id=$1 AND host_user_id=$2 AND status='live' RETURNING id", [req.params.id, req.user.id]);
    if (!r.rowCount) return res.status(403).json({ error: 'Somente quem iniciou a live pode encerrá-la.' });
    await query('UPDATE mf_live_members SET left_at=NOW() WHERE live_id=$1 AND left_at IS NULL', [req.params.id]);
    emitLive(req.params.id, 'live:ended', { liveId: req.params.id, reason: 'host_ended' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/lives/:id/messages', authRequired, async (req, res, next) => {
  try {
    if (!await requireActiveMember(req.params.id, req.user.id)) return res.status(403).json({ error: 'Entre na live para consultar os comentários.' });
    const r = await query(`SELECT m.id,m.user_id,m.content,m.created_at,u.username,u.display_name
      FROM mf_live_messages m JOIN mf_users u ON u.id=m.user_id WHERE m.live_id=$1
      ORDER BY m.created_at DESC LIMIT 100`, [req.params.id]);
    res.json({ items: r.rows.reverse() });
  } catch (e) { next(e); }
});

router.post('/lives/:id/messages', authRequired, async (req, res, next) => {
  try {
    if (!await requireActiveMember(req.params.id, req.user.id)) return res.status(403).json({ error: 'Entre na live para comentar.' });
    const content = String(req.body?.content || '').trim();
    if (!content || content.length > 500) return res.status(400).json({ error: 'O comentário deve ter entre 1 e 500 caracteres.' });
    const id = newId();
    const r = await query(`INSERT INTO mf_live_messages(id,live_id,user_id,content) VALUES($1,$2,$3,$4)
      RETURNING id,live_id,user_id,content,created_at`, [id, req.params.id, req.user.id, content]);
    const user = await query('SELECT username,display_name FROM mf_users WHERE id=$1', [req.user.id]);
    const message = { ...r.rows[0], ...user.rows[0] };
    emitLive(req.params.id, 'live:message', message);
    res.status(201).json({ message });
  } catch (e) { next(e); }
});

router.post('/lives/:id/reactions', authRequired, async (req, res, next) => {
  try {
    if (!await requireActiveMember(req.params.id, req.user.id)) return res.status(403).json({ error: 'Entre na live para reagir.' });
    const reaction = String(req.body?.reaction || '');
    if (!['heart','fire','clap','sparkles','laugh'].includes(reaction)) return res.status(400).json({ error: 'Reação inválida.' });
    const recent = await query("SELECT 1 FROM mf_live_reactions WHERE live_id=$1 AND user_id=$2 AND created_at>NOW()-INTERVAL '800 milliseconds' LIMIT 1", [req.params.id, req.user.id]);
    if (recent.rowCount) return res.status(429).json({ error: 'Aguarde um instante antes de enviar outra reação.' });
    const id = newId();
    const r = await query('INSERT INTO mf_live_reactions(id,live_id,user_id,reaction) VALUES($1,$2,$3,$4) RETURNING id,reaction,created_at', [id, req.params.id, req.user.id, reaction]);
    const user = await query('SELECT username,display_name FROM mf_users WHERE id=$1', [req.user.id]);
    const payload = { ...r.rows[0], userId: req.user.id, ...user.rows[0] };
    emitLive(req.params.id, 'live:reaction', payload);
    res.status(201).json({ reaction: payload });
  } catch (e) { next(e); }
});

router.post('/lives/:id/collab-requests', authRequired, async (req, res, next) => {
  try {
    const member = await requireActiveMember(req.params.id, req.user.id);
    if (!member || member.role !== 'viewer') return res.status(400).json({ error: 'Somente espectadores podem solicitar colaboração.' });
    const id = newId();
    try {
      await query("INSERT INTO mf_live_collab_requests(id,live_id,user_id) VALUES($1,$2,$3)", [id, req.params.id, req.user.id]);
    } catch (e) {
      if (e.code === '23505') return res.status(409).json({ error: 'Você já possui uma solicitação pendente nesta live.' });
      throw e;
    }
    const user = await query('SELECT username,display_name FROM mf_users WHERE id=$1', [req.user.id]);
    emitLive(req.params.id, 'live:collab-request', { id, liveId: req.params.id, userId: req.user.id, ...user.rows[0] });
    res.status(201).json({ id, status: 'pending' });
  } catch (e) { next(e); }
});

router.get('/lives/:id/collab-requests', authRequired, async (req, res, next) => {
  try {
    const owner = await query('SELECT 1 FROM mf_lives WHERE id=$1 AND host_user_id=$2 AND status=\'live\'', [req.params.id, req.user.id]);
    if (!owner.rowCount) return res.status(403).json({ error: 'Somente quem iniciou a live pode ver as solicitações.' });
    const r = await query(`SELECT r.id,r.user_id,r.created_at,u.username,u.display_name
      FROM mf_live_collab_requests r JOIN mf_users u ON u.id=r.user_id
      WHERE r.live_id=$1 AND r.status='pending' ORDER BY r.created_at`, [req.params.id]);
    res.json({ items: r.rows });
  } catch (e) { next(e); }
});

router.post('/lives/:id/collab-requests/:requestId/respond', authRequired, async (req, res, next) => {
  let client;
  try {
    client = await pool.connect();
    const accept = req.body?.accept === true;
    await client.query('BEGIN');
    const request = await client.query(`SELECT r.id,r.user_id,l.host_user_id,l.status
      FROM mf_live_collab_requests r JOIN mf_lives l ON l.id=r.live_id
      WHERE r.id=$1 AND r.live_id=$2 FOR UPDATE`, [req.params.requestId, req.params.id]);
    if (!request.rowCount || String(request.rows[0].host_user_id) !== String(req.user.id) || request.rows[0].status !== 'pending') {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Solicitação não encontrada ou você não é o anfitrião.' });
    }
    const targetId = request.rows[0].user_id;
    const nextStatus = accept ? 'accepted' : 'declined';
    await client.query('UPDATE mf_live_collab_requests SET status=$1,responded_at=NOW() WHERE id=$2', [nextStatus, req.params.requestId]);
    if (accept) {
      await client.query(`UPDATE mf_live_members SET role='cohost',left_at=NULL,joined_at=NOW()
        WHERE live_id=$1 AND user_id=$2`, [req.params.id, targetId]);
    }
    await client.query('COMMIT');
    if (accept) emitLive(req.params.id, 'live:collab-approved', { liveId: req.params.id, userId: targetId });
    emitLive(req.params.id, 'live:collab-response', { liveId: req.params.id, userId: targetId, status: nextStatus });
    await emitParticipants(req.params.id, accept ? 'promoted' : 'request_declined', targetId);
    res.json({ ok: true, status: nextStatus });
  } catch (e) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    next(e);
  } finally { client?.release(); }
});

router.get('/lives/:id/ice-config', authRequired, async (req, res, next) => {
  try {
    if (!await requireActiveMember(req.params.id, req.user.id)) return res.status(403).json({ error: 'Entre na live para obter a configuração de conexão.' });
    const raw = process.env.STUN_URLS || 'stun:stun.l.google.com:19302';
    const iceServers = [{ urls: raw.split(',').map(x => x.trim()).filter(Boolean) }];
    if (process.env.TURN_URLS && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
      iceServers.push({ urls: process.env.TURN_URLS.split(',').map(x => x.trim()).filter(Boolean), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
    }
    res.json({ iceServers, turnConfigured: iceServers.length > 1 });
  } catch (e) { next(e); }
});

module.exports = router;
