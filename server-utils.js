const { query } = require('./server-db');
const { newId } = require('./server-auth');
async function createNotification({userId,actorId=null,type,title,body='',entityType=null,entityId=null}) {
  if(!userId||userId===actorId)return null;
  const id=newId();
  await query(`INSERT INTO mf_notifications(id,user_id,actor_id,type,title,body,entity_type,entity_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[id,userId,actorId,type,title,body,entityType,entityId]);
  const io=global.__MIRAFRIENDS_IO__;
  if(io)io.to(`user:${userId}`).emit('notification:new',{id,type,title,body,entityType,entityId,created_at:new Date().toISOString()});
  return id;
}
async function audit(adminId,action,targetType=null,targetId=null,metadata={}) {
  await query('INSERT INTO mf_admin_audit(id,admin_id,action,target_type,target_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',[newId(),adminId,action,targetType,targetId,JSON.stringify(metadata)]);
}
async function purgeUser(client,userId) {
  if(!client || typeof client.query!=='function' || !userId) throw new TypeError('purgeUser requer uma transação e um identificador de conta.');
  const children=await client.query("SELECT id FROM mf_users WHERE controller_user_id=$1 AND account_type='sentimonster'",[userId]);
  for(const child of children.rows) await purgeUser(client,child.id);
  await client.query('DELETE FROM mf_calls WHERE caller_id=$1 OR callee_id=$1 OR conversation_id IN (SELECT id FROM mf_conversations WHERE created_by=$1)',[userId]);
  await client.query('DELETE FROM mf_messages WHERE sender_id=$1',[userId]);
  await client.query('DELETE FROM mf_conversation_members WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_conversations WHERE created_by=$1',[userId]);
  await client.query('DELETE FROM mf_story_views WHERE viewer_id=$1',[userId]);
  await client.query('DELETE FROM mf_story_likes WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_story_replies WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_stories WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_comments WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_post_likes WHERE user_id=$1',[userId]);
  await client.query('UPDATE mf_posts SET shared_post_id=NULL WHERE shared_post_id IN (SELECT id FROM mf_posts WHERE user_id=$1)',[userId]);
  await client.query('DELETE FROM mf_posts WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_universe_characters WHERE created_by=$1',[userId]);
  await client.query('DELETE FROM mf_universes WHERE creator_id=$1',[userId]);
  await client.query('DELETE FROM mf_universe_members WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_theater_chapters WHERE author_id=$1',[userId]);
  await client.query('DELETE FROM mf_theater_stories WHERE creator_id=$1',[userId]);
  await client.query('DELETE FROM mf_theater_members WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_clans WHERE leader_id=$1',[userId]);
  await client.query('DELETE FROM mf_clan_members WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_legacy_transfers WHERE from_user_id=$1 OR to_user_id=$1',[userId]);
  await client.query('DELETE FROM mf_universe_invitations WHERE user_id=$1 OR invited_by=$1',[userId]);
  await client.query('DELETE FROM mf_clan_invitations WHERE user_id=$1 OR invited_by=$1',[userId]);
  await client.query('DELETE FROM mf_theater_invitations WHERE user_id=$1 OR invited_by=$1',[userId]);
  await client.query('DELETE FROM mf_kwami_bonds WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_ai_threads WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_kwami_discoveries WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_games_progress WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_mentions WHERE actor_id=$1 OR target_id=$1',[userId]);
  await client.query('DELETE FROM mf_post_shares WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_notifications WHERE user_id=$1 OR actor_id=$1',[userId]);
  await client.query('DELETE FROM mf_friendships WHERE requester_id=$1 OR addressee_id=$1',[userId]);
  await client.query('DELETE FROM mf_blocks WHERE blocker_id=$1 OR blocked_id=$1',[userId]);
  await client.query('DELETE FROM mf_user_badges WHERE user_id=$1 OR assigned_by=$1',[userId]);
  await client.query('DELETE FROM mf_official_accounts WHERE user_id=$1 OR managed_by=$1',[userId]);
  await client.query('DELETE FROM mf_bans WHERE user_id=$1 OR banned_by=$1',[userId]);
  await client.query('UPDATE mf_reports SET target_user_id=NULL WHERE target_user_id=$1',[userId]);
  await client.query('UPDATE mf_reports SET resolved_by=NULL WHERE resolved_by=$1',[userId]);
  await client.query('DELETE FROM mf_reports WHERE reporter_id=$1',[userId]);
  await client.query('UPDATE mf_admin_settings SET updated_by=NULL WHERE updated_by=$1',[userId]);
  await client.query('DELETE FROM mf_admin_audit WHERE admin_id=$1',[userId]);
  await client.query('DELETE FROM mf_password_resets WHERE user_id=$1',[userId]);
  await client.query('UPDATE mf_posts SET media_id=NULL WHERE media_id IN (SELECT id FROM mf_media WHERE owner_id=$1)',[userId]);
  await client.query('UPDATE mf_messages SET media_id=NULL WHERE media_id IN (SELECT id FROM mf_media WHERE owner_id=$1)',[userId]);
  await client.query('UPDATE mf_stories SET media_id=NULL WHERE media_id IN (SELECT id FROM mf_media WHERE owner_id=$1)',[userId]);
  await client.query('UPDATE mf_clans SET emblem_media_id=NULL WHERE emblem_media_id IN (SELECT id FROM mf_media WHERE owner_id=$1)',[userId]);
  await client.query('DELETE FROM mf_media WHERE owner_id=$1',[userId]);
  await client.query('DELETE FROM mf_sessions WHERE user_id=$1',[userId]);
  await client.query('DELETE FROM mf_users WHERE id=$1',[userId]);
}
module.exports={createNotification,audit,purgeUser};
