const express=require('express');
const bcrypt=require('bcryptjs');
const jwt=require('jsonwebtoken');
const crypto=require('node:crypto');
const {query,pool}=require('./server-db');
const {newId,authRequired,requireAdmin}=require('./server-auth');
const {audit}=require('./server-utils');
const cfg=require('./server-config').loadConfig();
const router=express.Router();
function makeAdminTicket(userId,scope='admin'){return jwt.sign({sub:userId,scope},cfg.jwtSecret,{issuer:'mirafriends-admin',expiresIn:scope==='setup'?'10m':'2h'});}
function requireAdminUnlocked(req,res,next){
  try{
    const token=String(req.headers['x-mira-admin-session']||'');
    if(!token)return res.status(423).json({error:'Desbloqueie o MiraADM com a senha da área.'});
    const payload=jwt.verify(token,cfg.jwtSecret,{issuer:'mirafriends-admin'});
    if(payload.sub!==req.user.id||!['admin','setup'].includes(payload.scope))return res.status(403).json({error:'Passe administrativo inválido.'});
    if(payload.scope==='setup'&&req.path!=='/access-password')return res.status(423).json({error:'Defina a senha inicial do MiraADM antes de continuar.'});
    req.adminScope=payload.scope;
    next();
  }catch(e){return res.status(423).json({error:'Passe do MiraADM expirado. Abra a área novamente.'});}
}
function safeEqual(a,b){const x=Buffer.from(String(a||''));const y=Buffer.from(String(b||''));return x.length===y.length&&crypto.timingSafeEqual(x,y);}
function code(){return `MF-${crypto.randomInt(100000,999999)}`;}
async function uniqueCode(){for(let i=0;i<12;i++){const c=code();const r=await query('SELECT 1 FROM mf_users WHERE miracode=$1',[c]);if(!r.rowCount)return c;}throw new Error('Não foi possível gerar MiraCode.');}

// Bootstrap é permitido uma única vez, com token secreto do ambiente e sessão de usuário já autenticada.
router.post('/admin/bootstrap',authRequired,async(req,res,next)=>{
  try{
    if(!cfg.adminBootstrapToken)return res.status(503).json({error:'ADMIN_BOOTSTRAP_TOKEN não foi configurado no servidor.'});
    if(!safeEqual(req.body?.token,cfg.adminBootstrapToken))return res.status(403).json({error:'Token de inicialização inválido.'});
    const existing=await query('SELECT id FROM mf_users WHERE is_admin=TRUE AND deleted_at IS NULL LIMIT 1');
    if(existing.rowCount)return res.status(409).json({error:'A inicialização administrativa já foi concluída.'});
    await query('UPDATE mf_users SET is_admin=TRUE,updated_at=NOW() WHERE id=$1',[req.user.id]);
    await query('INSERT INTO mf_user_badges(user_id,badge_id,assigned_by) VALUES($1,\'badge-admin\',$1) ON CONFLICT DO NOTHING',[req.user.id]);
    await audit(req.user.id,'admin.bootstrap','user',req.user.id,{});
    res.json({ok:true,message:'Esta conta agora é administradora. Configure a senha do MiraADM no painel.'});
  }catch(e){next(e);}
});
router.use('/admin',authRequired,requireAdmin);
router.post('/admin/unlock',async(req,res,next)=>{
  try{const p=await query("SELECT access_password_hash FROM mf_admin_settings WHERE id='main'");if(!p.rows[0]?.access_password_hash)return res.json({ok:true,setupRequired:true,sessionToken:makeAdminTicket(req.user.id,'setup')});const valid=await bcrypt.compare(String(req.body?.password||''),p.rows[0].access_password_hash);if(!valid)return res.status(401).json({error:'Senha do MiraADM incorreta.'});res.json({ok:true,sessionToken:makeAdminTicket(req.user.id,'admin')});}
  catch(e){next(e);}
});
router.use('/admin',requireAdminUnlocked);
router.post('/admin/access-password',async(req,res,next)=>{
  try{const current=await query("SELECT access_password_hash FROM mf_admin_settings WHERE id='main'");if(req.adminScope==='setup'&&current.rows[0]?.access_password_hash)return res.status(409).json({error:'A senha inicial já foi configurada. Desbloqueie o MiraADM novamente.'});if(req.adminScope==='admin'&&!current.rows[0]?.access_password_hash)return res.status(409).json({error:'Use o fluxo de configuração inicial.'});const password=String(req.body?.password||'');if(password.length<10)return res.status(400).json({error:'A senha administrativa precisa ter pelo menos 10 caracteres.'});const hash=await bcrypt.hash(password,12);await query("UPDATE mf_admin_settings SET access_password_hash=$1,updated_by=$2,updated_at=NOW() WHERE id='main'",[hash,req.user.id]);await audit(req.user.id,'admin.access_password.updated','settings','main',{});res.json({ok:true,sessionToken:makeAdminTicket(req.user.id,'admin')});}
  catch(e){next(e);}
});
router.get('/admin/dashboard',async(req,res,next)=>{
  try{const [users,posts,reports,universes,clans]=await Promise.all([query("SELECT COUNT(*)::int AS total FROM mf_users WHERE deleted_at IS NULL"),query('SELECT COUNT(*)::int AS total FROM mf_posts'),query("SELECT COUNT(*)::int AS total FROM mf_reports WHERE status='open'"),query('SELECT COUNT(*)::int AS total FROM mf_universes'),query('SELECT COUNT(*)::int AS total FROM mf_clans')]);res.json({users:users.rows[0].total,posts:posts.rows[0].total,openReports:reports.rows[0].total,universes:universes.rows[0].total,clans:clans.rows[0].total});}
  catch(e){next(e);}
});
router.get('/admin/users',async(req,res,next)=>{
  try{const q=String(req.query.q||'').trim();const r=await query(`SELECT u.id,u.username,u.display_name,u.miracode,u.account_type,u.account_status,u.visibility,u.miraculous_slug,u.is_official,u.is_admin,u.created_at,EXISTS(SELECT 1 FROM mf_bans z WHERE z.user_id=u.id AND z.revoked_at IS NULL AND (z.expires_at IS NULL OR z.expires_at>NOW())) AS is_banned,
    COALESCE((SELECT json_agg(json_build_object('id',b.id,'label',b.label,'color',b.color)) FROM mf_user_badges ub JOIN mf_badge_definitions b ON b.id=ub.badge_id WHERE ub.user_id=u.id),'[]'::json) AS badges
    FROM mf_users u WHERE u.deleted_at IS NULL AND ($1='' OR u.username ILIKE $2 OR u.display_name ILIKE $2 OR u.miracode ILIKE $2) ORDER BY u.created_at DESC LIMIT 100`,[q,`%${q}%`]);res.json({items:r.rows});}
  catch(e){next(e);}
});
router.post('/admin/users/:id/badges',async(req,res,next)=>{
  try{const badgeId=String(req.body?.badgeId||'');const b=await query('SELECT id,label FROM mf_badge_definitions WHERE id=$1',[badgeId]);if(!b.rowCount)return res.status(404).json({error:'Etiqueta não encontrada.'});const user=await query('SELECT id FROM mf_users WHERE id=$1 AND deleted_at IS NULL',[req.params.id]);if(!user.rowCount)return res.status(404).json({error:'Conta não encontrada.'});await query('INSERT INTO mf_user_badges(user_id,badge_id,assigned_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[req.params.id,badgeId,req.user.id]);if(badgeId==='badge-admin')await query('UPDATE mf_users SET is_admin=TRUE,updated_at=NOW() WHERE id=$1',[req.params.id]);await audit(req.user.id,'admin.badge.assign','user',req.params.id,{badgeId});res.json({ok:true});}
  catch(e){next(e);}
});
router.delete('/admin/users/:id/badges/:badgeId',async(req,res,next)=>{
  try{await query('DELETE FROM mf_user_badges WHERE user_id=$1 AND badge_id=$2',[req.params.id,req.params.badgeId]);if(req.params.badgeId==='badge-admin'&&req.params.id!==req.user.id)await query('UPDATE mf_users SET is_admin=FALSE WHERE id=$1',[req.params.id]);await audit(req.user.id,'admin.badge.remove','user',req.params.id,{badgeId:req.params.badgeId});res.json({ok:true});}
  catch(e){next(e);}
});
router.post('/admin/badges',async(req,res,next)=>{
  try{const label=String(req.body?.label||'').trim();const color=String(req.body?.color||'#9c7be0');const description=String(req.body?.description||'').trim();if(label.length<2||label.length>40)return res.status(400).json({error:'Nome da etiqueta deve ter 2–40 caracteres.'});if(!/^#[0-9a-fA-F]{6}$/.test(color))return res.status(400).json({error:'Cor inválida.'});const id=`badge-${crypto.randomBytes(6).toString('hex')}`;await query('INSERT INTO mf_badge_definitions(id,label,color,description) VALUES($1,$2,$3,$4)',[id,label,color,description]);await audit(req.user.id,'admin.badge.create','badge',id,{label});res.status(201).json({id,label,color});}
  catch(e){if(e.code==='23505')return res.status(409).json({error:'Já existe uma etiqueta com esse nome.'});next(e);}
});
router.get('/admin/badges',async(req,res,next)=>{try{const r=await query('SELECT id,label,color,description FROM mf_badge_definitions ORDER BY label');res.json({items:r.rows});}catch(e){next(e);}});
router.post('/admin/users/:id/ban',async(req,res,next)=>{
  try{const user=await query('SELECT id FROM mf_users WHERE id=$1 AND deleted_at IS NULL',[req.params.id]);if(!user.rowCount)return res.status(404).json({error:'Conta não encontrada.'});if(req.params.id===req.user.id)return res.status(400).json({error:'Você não pode banir a própria conta.'});const reason=String(req.body?.reason||'').trim();if(reason.length<3)return res.status(400).json({error:'Informe um motivo.'});const days=req.body?.durationDays===null||req.body?.durationDays===undefined?null:Number(req.body.durationDays);if(days!==null&&(!Number.isFinite(days)||days<1||days>3650))return res.status(400).json({error:'Duração inválida.'});const expires=days===null?null:new Date(Date.now()+days*86400000);const id=newId();await query('INSERT INTO mf_bans(id,user_id,banned_by,reason,expires_at) VALUES($1,$2,$3,$4,$5)',[id,req.params.id,req.user.id,reason,expires]);await query('UPDATE mf_sessions SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL',[req.params.id]);await audit(req.user.id,'admin.user.ban','user',req.params.id,{reason,durationDays:days});res.json({ok:true,id,expiresAt:expires});}
  catch(e){next(e);}
});
router.post('/admin/users/:id/unban',async(req,res,next)=>{try{await query('UPDATE mf_bans SET revoked_at=NOW() WHERE user_id=$1 AND revoked_at IS NULL',[req.params.id]);await audit(req.user.id,'admin.user.unban','user',req.params.id,{});res.json({ok:true});}catch(e){next(e);}});
router.post('/admin/users/:id/promote',async(req,res,next)=>{try{if(req.params.id===req.user.id)return res.status(400).json({error:'Sua conta já possui acesso administrativo.'});const r=await query('UPDATE mf_users SET is_admin=TRUE,updated_at=NOW() WHERE id=$1 AND deleted_at IS NULL RETURNING id',[req.params.id]);if(!r.rowCount)return res.status(404).json({error:'Conta não encontrada.'});await query("INSERT INTO mf_user_badges(user_id,badge_id,assigned_by) VALUES($1,'badge-admin',$2) ON CONFLICT DO NOTHING",[req.params.id,req.user.id]);await audit(req.user.id,'admin.user.promote','user',req.params.id,{});res.json({ok:true});}catch(e){next(e);}});
router.post('/admin/users/:id/demote',async(req,res,next)=>{try{if(req.params.id===req.user.id)return res.status(400).json({error:'Não é permitido remover a própria administração.'});await query('UPDATE mf_users SET is_admin=FALSE WHERE id=$1',[req.params.id]);await query("DELETE FROM mf_user_badges WHERE user_id=$1 AND badge_id='badge-admin'",[req.params.id]);await audit(req.user.id,'admin.user.demote','user',req.params.id,{});res.json({ok:true});}catch(e){next(e);}});
router.post('/admin/official-accounts',async(req,res,next)=>{
  try{const displayName=String(req.body?.displayName||'').trim();const username=String(req.body?.username||'').trim().toLowerCase();const bio=String(req.body?.bio||'').trim();if(displayName.length<2||displayName.length>50)return res.status(400).json({error:'Nome inválido.'});if(!/^[a-z0-9_.]{3,24}$/.test(username))return res.status(400).json({error:'Username inválido.'});const code=await uniqueCode();const id=newId();const client=await pool.connect();try{await client.query('BEGIN');await client.query(`INSERT INTO mf_users(id,username,display_name,miracode,bio,account_type,is_official,visibility) VALUES($1,$2,$3,$4,$5,'official',TRUE,'public')`,[id,username,displayName,code,bio]);await client.query('INSERT INTO mf_official_accounts(user_id,character_name,managed_by) VALUES($1,$2,$3)',[id,displayName,req.user.id]);await client.query("INSERT INTO mf_user_badges(user_id,badge_id,assigned_by) VALUES($1,'badge-official',$2) ON CONFLICT DO NOTHING",[id,req.user.id]);await client.query('COMMIT');}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}await audit(req.user.id,'admin.official.create','user',id,{username});res.status(201).json({id,username,displayName,miracode:code});}
  catch(e){if(e.code==='23505')return res.status(409).json({error:'Username ou MiraCode já está em uso.'});next(e);}
});

router.post('/admin/official-accounts/:id/posts',async(req,res,next)=>{
  try{
    const content=String(req.body?.content||'').trim();
    if(!content||content.length>5000)return res.status(400).json({error:'A publicação precisa ter de 1 a 5.000 caracteres.'});
    const official=await query('SELECT user_id FROM mf_official_accounts WHERE user_id=$1',[req.params.id]);
    if(!official.rowCount)return res.status(404).json({error:'Conta oficial não encontrada.'});
    const id=newId();
    await query("INSERT INTO mf_posts(id,user_id,content,kind,visibility) VALUES($1,$2,$3,'post','public')",[id,req.params.id,content]);
    await audit(req.user.id,'admin.official.post.create','post',id,{officialAccountId:req.params.id});
    res.status(201).json({id});
  }catch(e){next(e);}
});

router.get('/admin/official-accounts',async(req,res,next)=>{try{const r=await query(`SELECT u.id,u.username,u.display_name,u.miracode,o.character_name FROM mf_official_accounts o JOIN mf_users u ON u.id=o.user_id ORDER BY o.created_at DESC`);res.json({items:r.rows});}catch(e){next(e);}});
router.get('/admin/reports',async(req,res,next)=>{try{const r=await query(`SELECT r.id,r.target_type,r.target_id,r.reason,r.details,r.status,r.created_at,u.username AS reporter_username,t.username AS target_username FROM mf_reports r JOIN mf_users u ON u.id=r.reporter_id LEFT JOIN mf_users t ON t.id=r.target_user_id WHERE r.status IN ('open','reviewing') ORDER BY r.created_at DESC LIMIT 100`);res.json({items:r.rows});}catch(e){next(e);}});
router.post('/admin/reports/:id/resolve',async(req,res,next)=>{try{const r=await query("UPDATE mf_reports SET status='resolved',resolved_by=$1,resolved_at=NOW() WHERE id=$2 AND status IN ('open','reviewing') RETURNING id",[req.user.id,req.params.id]);if(!r.rowCount)return res.status(404).json({error:'Denúncia não encontrada.'});await audit(req.user.id,'admin.report.resolve','report',req.params.id,{});res.json({ok:true});}catch(e){next(e);}});
router.post('/admin/reports/:id/dismiss',async(req,res,next)=>{try{const r=await query("UPDATE mf_reports SET status='dismissed',resolved_by=$1,resolved_at=NOW() WHERE id=$2 AND status IN ('open','reviewing') RETURNING id",[req.user.id,req.params.id]);if(!r.rowCount)return res.status(404).json({error:'Denúncia não encontrada.'});await audit(req.user.id,'admin.report.dismiss','report',req.params.id,{});res.json({ok:true});}catch(e){next(e);}});
router.get('/admin/audit',async(req,res,next)=>{try{const r=await query('SELECT a.*,u.username AS admin_username FROM mf_admin_audit a JOIN mf_users u ON u.id=a.admin_id ORDER BY a.created_at DESC LIMIT 200');res.json({items:r.rows});}catch(e){next(e);}});


router.get('/admin/posts',async(req,res,next)=>{try{const q=String(req.query.q||'').trim();const r=await query(`SELECT p.id,p.content,p.kind,p.created_at,u.id AS user_id,u.username,u.display_name FROM mf_posts p JOIN mf_users u ON u.id=p.user_id WHERE $1='' OR p.content ILIKE $2 OR u.username ILIKE $2 ORDER BY p.created_at DESC LIMIT 100`,[q,`%${q}%`]);res.json({items:r.rows});}catch(e){next(e);}});
router.delete('/admin/posts/:id',async(req,res,next)=>{try{const r=await query('DELETE FROM mf_posts WHERE id=$1 RETURNING id,user_id',[req.params.id]);if(!r.rowCount)return res.status(404).json({error:'Publicação não encontrada.'});await audit(req.user.id,'admin.post.remove','post',req.params.id,{ownerId:r.rows[0].user_id});res.json({ok:true});}catch(e){next(e);}});

module.exports=router;
