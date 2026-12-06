const {query}=require('./server-db');
const {newId}=require('./server-auth');
const {createNotification}=require('./server-utils');
async function notifyMentions(text,actorId,entityType,entityId){
  const names=[...new Set([...String(text||'').matchAll(/@([a-z0-9_.]{3,24})/gi)].map(m=>m[1].toLowerCase()))];
  if(!names.length)return;
  const users=await query('SELECT id,username FROM mf_users WHERE LOWER(username)=ANY($1::text[]) AND deleted_at IS NULL AND account_status=\'active\'', [names]);
  for(const user of users.rows){
    await query('INSERT INTO mf_mentions(id,actor_id,target_id,entity_type,entity_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[newId(),actorId,user.id,entityType,entityId]);
    await createNotification({userId:user.id,actorId,type:'mention',title:'Você foi mencionado',body:`Você foi mencionado em ${entityType==='story'?'um Story':entityType==='comment'?'um comentário':'uma publicação'}.`,entityType,entityId});
  }
}
module.exports={notifyMentions};
