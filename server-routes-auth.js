const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const { query, pool } = require('./server-db');
const { newId, hashValue, issueSession, authRequired, profileContext } = require('./server-auth');
const { purgeUser } = require('./server-utils');
const { validateRegistration, validateLogin } = require('./server-validation');
const router = express.Router();

function createMiracode() { return `MF-${crypto.randomInt(100000,999999)}`; }
async function uniqueMiracode() {
  for (let i=0;i<12;i++) { const code=createMiracode(); const r=await query('SELECT 1 FROM mf_users WHERE miracode=$1',[code]); if(!r.rowCount)return code; }
  throw new Error('Não foi possível gerar um MiraCode único.');
}
function publicUser(row) {
  if (!row) return null;
  const {password_hash,email,...safe}=row; return {...safe, avatar_url:row.avatar_media_id?`/api/media/${row.avatar_media_id}`:null, banner_url:row.banner_media_id?`/api/media/${row.banner_media_id}`:null, avatar_media_id:undefined, banner_media_id:undefined};
}
router.post('/auth/register', async (req,res,next)=>{
  try {
    const {username,password,displayName}=req.body||{};
    const validation=validateRegistration({username,password,displayName});
    if(!validation.ok)return res.status(400).json({error:validation.error});
    const cleanUsername=validation.username;
    const cleanName=validation.displayName;
    const exists=await query('SELECT 1 FROM mf_users WHERE LOWER(username)=LOWER($1)',[cleanUsername]);
    if(exists.rowCount) return res.status(409).json({error:'Este nome de usuário já está em uso.'});
    const passwordHash=await bcrypt.hash(password,12); const id=newId(); const miracode=await uniqueMiracode();
    const created=await query(`INSERT INTO mf_users(id,username,password_hash,display_name,miracode)
      VALUES($1,$2,$3,$4,$5) RETURNING id,username,display_name,miracode,bio,miraculous_slug,holder_name,account_type,account_status,visibility,is_official,is_admin,preferences,created_at`,
      [id,cleanUsername,passwordHash,cleanName,miracode]);
    const session=await issueSession(created.rows[0]);
    res.status(201).json({token:session.token,expiresAt:session.expiresAt,user:publicUser(created.rows[0])});
  } catch(err){ next(err); }
});
router.post('/auth/login', async (req,res,next)=>{
  try {
    const {login,password}=req.body||{};
    const validation=validateLogin({login,password});
    if(!validation.ok)return res.status(400).json({error:validation.error});
    const identity=validation.identity;
    const result=await query(`SELECT id,username,password_hash,display_name,miracode,bio,avatar_media_id,miraculous_slug,holder_name,account_type,controller_user_id,account_status,visibility,is_official,is_admin,preferences,created_at
      FROM mf_users WHERE deleted_at IS NULL AND (LOWER(username)=LOWER($1) OR UPPER(miracode)=UPPER($1)) LIMIT 1`,[identity]);
    if(!result.rowCount||!result.rows[0].password_hash) return res.status(401).json({error:'Credenciais inválidas.'});
    const user=result.rows[0]; const valid=await bcrypt.compare(String(password),user.password_hash);
    if(!valid) return res.status(401).json({error:'Credenciais inválidas.'});
    if(user.account_status==='deleted') return res.status(403).json({error:'Esta conta foi excluída.'});
    if(user.account_type==='sentimonster') return res.status(403).json({error:'Contas sentimonstros são perfis temporários controlados pelo portador do Pavão. Entre pela conta criadora e selecione o perfil.'});
    const ban=await query(`SELECT reason,expires_at FROM mf_bans WHERE user_id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>NOW()) ORDER BY created_at DESC LIMIT 1`,[user.id]);
    if(ban.rowCount) return res.status(403).json({error:`Conta suspensa: ${ban.rows[0].reason}`});
    const session=await issueSession(user);
    res.json({token:session.token,expiresAt:session.expiresAt,user:publicUser(user)});
  }catch(err){next(err);}
});
router.post('/auth/logout',authRequired,async(req,res,next)=>{
  try{await query('UPDATE mf_sessions SET revoked_at=NOW() WHERE id=$1',[req.sessionId]);res.json({ok:true});}catch(err){next(err);}
});
router.post('/auth/password/change',authRequired,async(req,res,next)=>{
  try{
    const currentPassword=String(req.body?.currentPassword||'');
    const newPassword=String(req.body?.newPassword||'');
    if(newPassword.length<8||newPassword.length>128)return res.status(400).json({error:'A nova senha precisa ter entre 8 e 128 caracteres.'});
    const current=await query('SELECT password_hash FROM mf_users WHERE id=$1 AND deleted_at IS NULL',[req.user.id]);
    if(!current.rowCount||!await bcrypt.compare(currentPassword,current.rows[0].password_hash||''))return res.status(401).json({error:'A senha atual está incorreta.'});
    const nextHash=await bcrypt.hash(newPassword,12);
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      await client.query('UPDATE mf_users SET password_hash=$1,updated_at=NOW() WHERE id=$2',[nextHash,req.user.id]);
      await client.query('UPDATE mf_sessions SET revoked_at=NOW() WHERE user_id=$1 AND id<>$2 AND revoked_at IS NULL',[req.user.id,req.sessionId]);
      await client.query('COMMIT');
    }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
    res.json({ok:true,message:'Senha alterada. As outras sessões foram encerradas.'});
  }catch(err){next(err);}
});

router.get('/me',authRequired,profileContext,async(req,res,next)=>{
  try{
    const r=await query(`SELECT u.id,u.username,u.display_name,u.miracode,u.bio,u.avatar_media_id,u.banner_media_id,u.miraculous_slug,u.holder_name,u.account_type,u.controller_user_id,u.account_status,u.visibility,u.is_official,u.is_admin,u.preferences,u.created_at,
      (SELECT COUNT(*)::int FROM mf_posts p WHERE p.user_id=u.id) AS post_count,
      (SELECT COUNT(*)::int FROM mf_friendships f WHERE f.status='accepted' AND (f.requester_id=u.id OR f.addressee_id=u.id)) AS friend_count
      FROM mf_users u WHERE u.id=$1`,[req.profileUserId]);
    res.json({user:publicUser(r.rows[0])});
  }catch(err){next(err);}
});
router.patch('/me',authRequired,profileContext,async(req,res,next)=>{
  try{
    const userId=req.profileUserId;const displayName=req.body?.displayName===undefined?null:String(req.body.displayName).trim();const bio=req.body?.bio===undefined?null:String(req.body.bio).slice(0,500);let avatarMediaId;let bannerMediaId;
    if(displayName!==null&&(displayName.length<2||displayName.length>50))return res.status(400).json({error:'Nome deve ter 2–50 caracteres.'});
    if(Object.prototype.hasOwnProperty.call(req.body||{},'avatarMediaId')){
      avatarMediaId=req.body.avatarMediaId||null;
      if(avatarMediaId){const media=await query("SELECT id FROM mf_media WHERE id=$1 AND owner_id=$2 AND mime_type LIKE 'image/%'",[avatarMediaId,req.profileUserId || req.user.id]);if(!media.rowCount)return res.status(400).json({error:'A imagem de perfil não está disponível.'});}
      await query('UPDATE mf_users SET avatar_media_id=$1 WHERE id=$2',[avatarMediaId,userId]);
    }
    if(Object.prototype.hasOwnProperty.call(req.body||{},'bannerMediaId')){
      bannerMediaId=req.body.bannerMediaId||null;
      if(bannerMediaId){const media=await query("SELECT id FROM mf_media WHERE id=$1 AND owner_id=$2 AND mime_type LIKE 'image/%'",[bannerMediaId,req.profileUserId || req.user.id]);if(!media.rowCount)return res.status(400).json({error:'A imagem do banner não está disponível.'});}
      await query('UPDATE mf_users SET banner_media_id=$1 WHERE id=$2',[bannerMediaId,userId]);
    }
    await query(`UPDATE mf_users SET display_name=COALESCE($1,display_name),bio=COALESCE($2,bio),updated_at=NOW() WHERE id=$3`,[displayName,bio,userId]);
    const r=await query('SELECT id,username,display_name,miracode,bio,avatar_media_id,banner_media_id,miraculous_slug,holder_name,account_type,account_status,visibility,is_official,is_admin,preferences FROM mf_users WHERE id=$1',[userId]);res.json({user:publicUser(r.rows[0])});
  }catch(err){next(err);}
});
router.put('/account/miraculous',authRequired,profileContext,async(req,res,next)=>{
  try{
    const slug=String(req.body?.miraculousSlug||'');const holder=String(req.body?.holderName||'').slice(0,100);
    const allowed=['joaninha','gato','raposa','tartaruga','abelha','cavalo','serpente','coelho','dragao','macaco','porco','pavao','borboleta','tigre','rato','boi','cabra','cao','galo'];
    if(!allowed.includes(slug))return res.status(400).json({error:'Miraculous não reconhecido.'});
    const r=await query(`UPDATE mf_users SET miraculous_slug=$1,holder_name=$2,updated_at=NOW() WHERE id=$3 RETURNING id,username,display_name,miracode,bio,miraculous_slug,holder_name,account_type,account_status,visibility,is_official,is_admin,preferences`,[slug,holder,req.profileUserId || req.user.id]);
    res.json({user:r.rows[0]});
  }catch(err){next(err);}
});
router.patch('/account/settings',authRequired,async(req,res,next)=>{
  try{
    const visibility=req.body?.visibility;
    if(visibility&&!['public','private','hidden'].includes(visibility))return res.status(400).json({error:'Visibilidade inválida.'});
    const prefs=req.body?.preferences;
    const r=await query(`UPDATE mf_users SET visibility=COALESCE($1,visibility),preferences=CASE WHEN $2::jsonb IS NULL THEN preferences ELSE preferences || $2::jsonb END,updated_at=NOW()
      WHERE id=$3 RETURNING id,username,display_name,miracode,visibility,account_status,preferences`,[visibility||null,prefs?JSON.stringify(prefs):null,req.user.id]);
    res.json({user:r.rows[0]});
  }catch(err){next(err);}
});
router.post('/account/pause',authRequired,async(req,res,next)=>{try{await query("UPDATE mf_users SET account_status='paused',updated_at=NOW() WHERE id=$1",[req.user.id]);res.json({ok:true,account_status:'paused'});}catch(err){next(err);}});
router.post('/account/resume',authRequired,async(req,res,next)=>{try{await query("UPDATE mf_users SET account_status='active',updated_at=NOW() WHERE id=$1 AND deleted_at IS NULL",[req.user.id]);res.json({ok:true,account_status:'active'});}catch(err){next(err);}});
router.delete('/account',authRequired,async(req,res,next)=>{
  try{
    if(req.user.account_type==='sentimonster')return res.status(403).json({error:'Use a conta criadora para dispensar este perfil temporário.'});
    const {password,confirmation}=req.body||{};if(String(confirmation||'')!==req.user.username)return res.status(400).json({error:'Confirmação de nome de usuário incorreta.'});
    const r=await query('SELECT password_hash FROM mf_users WHERE id=$1',[req.user.id]);if(!r.rowCount||!await bcrypt.compare(String(password||''),r.rows[0].password_hash||''))return res.status(401).json({error:'Senha incorreta.'});
    const client=await pool.connect();try{await client.query('BEGIN');await purgeUser(client,req.user.id);await client.query('COMMIT');}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
    res.json({ok:true,message:'Conta e dados associados foram excluídos.'});
  }catch(err){next(err);}
});
router.get('/sentimonsters',authRequired,async(req,res,next)=>{try{const r=await query(`SELECT id,username,display_name,miracode,bio,miraculous_slug,account_type,account_status,visibility,created_at FROM mf_users WHERE controller_user_id=$1 AND account_type='sentimonster' AND deleted_at IS NULL ORDER BY created_at DESC`,[req.user.id]);res.json({items:r.rows});}catch(err){next(err);}});
router.post('/sentimonsters',authRequired,async(req,res,next)=>{
  try{
    const owner=await query('SELECT miraculous_slug FROM mf_users WHERE id=$1',[req.user.id]);if(owner.rows[0]?.miraculous_slug!=='pavao')return res.status(403).json({error:'Somente a conta que possui o Miraculous do Pavão pode criar um sentimonstro.'});
    const displayName=String(req.body?.displayName||'').trim();if(displayName.length<2||displayName.length>40)return res.status(400).json({error:'Informe um nome de 2 a 40 caracteres.'});
    const id=newId();const username=`sent_${crypto.randomBytes(4).toString('hex')}`;const code=await uniqueMiracode();
    const r=await query(`INSERT INTO mf_users(id,username,display_name,miracode,account_type,controller_user_id,miraculous_slug,holder_name)
      VALUES($1,$2,$3,$4,'sentimonster',$5,'pavao',$6) RETURNING id,username,display_name,miracode,bio,account_type,controller_user_id,miraculous_slug,account_status,visibility,created_at`,[id,username,displayName,code,req.user.id,req.user.display_name]);
    res.status(201).json({sentimonster:r.rows[0]});
  }catch(err){next(err);}
});
router.delete('/sentimonsters/:id',authRequired,async(req,res,next)=>{
  try{
    const own=await query(`SELECT id FROM mf_users WHERE id=$1 AND controller_user_id=$2 AND account_type='sentimonster' AND deleted_at IS NULL`,[req.params.id,req.user.id]);
    if(!own.rowCount)return res.status(404).json({error:'Sentimonstro não encontrado ou não pertence a esta conta.'});
    const client=await pool.connect();try{await client.query('BEGIN');await purgeUser(client,req.params.id);await client.query('COMMIT');}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
    res.json({ok:true,message:'Sentimonstro dispensado e perfil excluído.'});
  }catch(err){next(err);}
});

module.exports = router;
