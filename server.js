require('dotenv').config();
const http=require('node:http');
const {loadConfig}=require('./server-config');
const {pool,ping}=require('./server-db');
const {migrate}=require('./server-migrate');
const {createApp}=require('./server-api');
const {attachRealtime}=require('./server-realtime');

async function start(){
  const cfg=loadConfig();
  try{
    await ping();console.log('[startup] PostgreSQL conectado.');
    await migrate();
  }catch(err){
    console.error('[startup] Não foi possível preparar o banco:',err.message);
    await pool.end().catch(()=>{});process.exit(1);
  }
  const app=createApp();const server=http.createServer(app);attachRealtime(server);
  server.listen(cfg.port,'0.0.0.0',()=>console.log(`[startup] MiraFriends Server ativo na porta ${cfg.port}.`));
  const shutdown=signal=>{console.log(`[shutdown] ${signal}`);server.close(async()=>{await pool.end().catch(()=>{});process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();};
  process.on('SIGTERM',()=>shutdown('SIGTERM'));process.on('SIGINT',()=>shutdown('SIGINT'));
}
start().catch(err=>{console.error('[fatal]',err.message);process.exit(1);});
