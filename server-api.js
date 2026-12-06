const express=require('express');
const cors=require('cors');
const helmet=require('helmet');
const rateLimit=require('express-rate-limit');
const cfg=require('./server-config').loadConfig();
const authRoutes=require('./server-routes-auth');
const socialRoutes=require('./server-routes-social');
const moduleRoutes=require('./server-routes-modules');
const adminRoutes=require('./server-routes-admin');
const liveRoutes=require('./server-routes-live');
const {ping}=require('./server-db');

function createApp(){
  const app=express();app.disable('x-powered-by');app.set('trust proxy',1);
  app.use(helmet({crossOriginResourcePolicy:{policy:'cross-origin'},contentSecurityPolicy:false}));
  app.use(cors({origin:(origin,callback)=>{if(!origin||cfg.corsOrigins.includes(origin))return callback(null,true);return callback(new Error('Origem não permitida por CORS.'));},credentials:true,maxAge:600}));
  app.options('*',cors({origin:(origin,callback)=>{if(!origin||cfg.corsOrigins.includes(origin))return callback(null,true);return callback(new Error('Origem não permitida por CORS.'));},credentials:true}));
  app.use(express.json({limit:'2mb'}));app.use(express.urlencoded({extended:false,limit:'1mb'}));
  app.use(rateLimit({windowMs:15*60*1000,limit:300,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Muitas solicitações. Tente novamente mais tarde.'}}));
  app.use('/api/auth',rateLimit({windowMs:15*60*1000,limit:25,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Muitas tentativas de autenticação. Aguarde antes de tentar novamente.'}}));
  app.get('/health',async(req,res)=>{try{const db=await ping();res.json({ok:true,service:'mirafriends-server',database:'connected',ai:{miraxConfigured:Boolean(cfg.mfAiEndpoint&&cfg.mfAiModel&&cfg.mfAiAccessToken),kwamiConfigured:Boolean(cfg.kwamiAiEndpoint&&cfg.kwamiAiModel&&cfg.kwamiAiAccessToken)},mediaMaxBytes:cfg.mediaMaxBytes,time:db.now});}catch(e){res.status(503).json({ok:false,service:'mirafriends-server',database:'unavailable'});}});
  app.get('/api/health',async(req,res)=>{try{await ping();res.json({ok:true});}catch(e){res.status(503).json({ok:false,error:'Banco de dados indisponível.'});}});
  app.use('/api',authRoutes);app.use('/api',socialRoutes);app.use('/api',moduleRoutes);app.use('/api',adminRoutes);app.use('/api',liveRoutes);
  app.use((req,res)=>res.status(404).json({error:'Rota não encontrada.'}));
  app.use((err,req,res,next)=>{
    if(res.headersSent)return next(err);
    if(err?.message?.includes('CORS'))return res.status(403).json({error:err.message});
    if(err?.code==='LIMIT_FILE_SIZE')return res.status(413).json({error:`Arquivo excede o limite de ${Math.floor(cfg.mediaMaxBytes/1024/1024)} MB.`});
    console.error('[api error]',{path:req.path,message:err.message,code:err.code,detail:err.detail,stack:cfg.nodeEnv==='production'?undefined:err.stack});
    const status=Number(err.status)|| (err.code==='23505'?409:500);
    const exposeMessage = err.expose === true || status === 502 || status === 503;
    res.status(status).json({error:exposeMessage ? err.message : status>=500?'Erro interno do servidor. Consulte os logs do serviço.':err.message});
  });
  return app;
}
module.exports={createApp};
