const {Server}=require('socket.io');
const jwt=require('jsonwebtoken');
const cfg=require('./server-config').loadConfig();
const {query}=require('./server-db');
function attachRealtime(httpServer){
  const io=new Server(httpServer,{cors:{origin:(origin,cb)=>{if(!origin||cfg.corsOrigins.includes(origin))return cb(null,true);return cb(new Error('Origem não permitida pelo CORS.'));},credentials:true},maxHttpBufferSize:1e6,pingInterval:25000,pingTimeout:20000});
  const online=new Map();
  io.use(async(socket,next)=>{
    try{
      const token=socket.handshake.auth?.token||String(socket.handshake.headers.authorization||'').replace(/^Bearer /,'');
      if(!token)return next(new Error('Autenticação necessária.'));
      const payload=jwt.verify(token,cfg.jwtSecret,{issuer:'mirafriends'});
      const r=await query(`SELECT u.id,u.account_status,u.deleted_at,s.id AS session_id FROM mf_users u JOIN mf_sessions s ON s.user_id=u.id WHERE u.id=$1 AND s.id=$2 AND s.revoked_at IS NULL AND s.expires_at>NOW()`,[payload.sub,payload.sid]);
      if(!r.rowCount||r.rows[0].deleted_at||r.rows[0].account_status==='deleted')return next(new Error('Sessão inválida.'));
      socket.userId=r.rows[0].id;socket.sessionId=payload.sid;next();
    }catch(e){next(new Error('Token inválido.'));}
  });
  io.on('connection',socket=>{
    const userId=socket.userId;socket.join(`user:${userId}`);
    online.set(userId,(online.get(userId)||0)+1);
    socket.on('presence:join',async()=>{
      try{const f=await query(`SELECT CASE WHEN requester_id=$1 THEN addressee_id ELSE requester_id END AS id FROM mf_friendships WHERE status='accepted' AND (requester_id=$1 OR addressee_id=$1)`,[userId]);for(const friend of f.rows)socket.join(`user:${friend.id}`);for(const friend of f.rows)io.to(`user:${friend.id}`).emit('presence:update',{userId,status:'online'});}catch(e){socket.emit('server:error',{message:'Não foi possível sincronizar presença.'});}
    });
    socket.on('conversation:join',async payload=>{
      const id=String(payload?.conversationId||'');if(!id)return;
      try{const r=await query('SELECT 1 FROM mf_conversation_members WHERE conversation_id=$1 AND user_id=$2',[id,userId]);if(r.rowCount)socket.join(`conversation:${id}`);else socket.emit('server:error',{message:'Você não pertence a esta conversa.'});}catch(e){socket.emit('server:error',{message:'Falha ao entrar na conversa.'});}
    });
    socket.on('typing:start',async payload=>{const id=String(payload?.conversationId||'');if(!id)return;const r=await query('SELECT 1 FROM mf_conversation_members WHERE conversation_id=$1 AND user_id=$2',[id,userId]);if(r.rowCount)socket.to(`conversation:${id}`).emit('typing:update',{conversationId:id,userId,typing:true});});
    socket.on('typing:stop',payload=>{const id=String(payload?.conversationId||'');if(id)socket.to(`conversation:${id}`).emit('typing:update',{conversationId:id,userId,typing:false});});
    socket.on('call:join',async payload=>{const callId=String(payload?.callId||'');if(!callId)return;const r=await query("SELECT id FROM mf_calls WHERE id=$1 AND (caller_id=$2 OR callee_id=$2) AND status IN ('ringing','accepted')",[callId,userId]);if(r.rowCount)socket.join(`call:${callId}`);});
    socket.on('call:signal',async payload=>{
      const callId=String(payload?.callId||'');const signal=payload?.signal;if(!callId||!signal||typeof signal!=='object')return;
      try{const r=await query("SELECT caller_id,callee_id FROM mf_calls WHERE id=$1 AND (caller_id=$2 OR callee_id=$2) AND status IN ('ringing','accepted')",[callId,userId]);if(!r.rowCount)return;const target=r.rows[0].caller_id===userId?r.rows[0].callee_id:r.rows[0].caller_id;io.to(`user:${target}`).emit('call:signal',{callId,from:userId,signal});}catch(e){socket.emit('server:error',{message:'Falha na sinalização da chamada.'});}
    });
    socket.on('live:enter',async payload=>{
      const liveId=String(payload?.liveId||'');if(!liveId||liveId.length>80)return;
      try{
        const member=await query("SELECT 1 FROM mf_live_members m JOIN mf_lives l ON l.id=m.live_id WHERE m.live_id=$1 AND m.user_id=$2 AND m.left_at IS NULL AND l.status='live'",[liveId,userId]);
        if(!member.rowCount)return socket.emit('server:error',{message:'Entre na live antes de conectar o áudio e o vídeo.'});
        socket.join(`live:${liveId}`);
        const participants=await query("SELECT user_id,role FROM mf_live_members WHERE live_id=$1 AND left_at IS NULL",[liveId]);
        socket.emit('live:ready',{liveId,participants:participants.rows});
      }catch(e){socket.emit('server:error',{message:'Não foi possível conectar à live.'});}
    });
    socket.on('live:leave',payload=>{
      const liveId=String(payload?.liveId||'');
      if(!liveId||liveId.length>80)return;
      // O HTTP já atualizou a participação; remova também todas as abas desta conta da sala.
      io.in(`user:${userId}`).socketsLeave(`live:${liveId}`);
    });
    socket.on('live:signal',async payload=>{
      const liveId=String(payload?.liveId||'');const target=String(payload?.toUserId||'');const signal=payload?.signal;
      if(!liveId||!target||target===userId||!signal||typeof signal!=='object'||JSON.stringify(signal).length>120000)return;
      try{
        const members=await query("SELECT user_id FROM mf_live_members WHERE live_id=$1 AND user_id::text=ANY($2::text[]) AND left_at IS NULL",[liveId,[userId,target]]);
        if(members.rowCount!==2)return;
        const active=await query("SELECT 1 FROM mf_lives WHERE id=$1 AND status='live'",[liveId]);if(!active.rowCount)return;
        io.to(`user:${target}`).emit('live:signal',{liveId,fromUserId:userId,signal});
      }catch(e){socket.emit('server:error',{message:'Falha na sinalização de áudio/vídeo da live.'});}
    });
    socket.on('disconnecting',()=>{
      const liveRooms=[...socket.rooms].filter(room=>room.startsWith('live:'));
      void (async()=>{
        // O evento disconnecting ocorre antes de o Socket.IO limpar as salas.
        for(const room of liveRooms){
          const liveId=room.slice(5);
          try{
            const remaining=await io.in(room).fetchSockets();
            if(remaining.some(other=>other.id!==socket.id&&String(other.userId)===String(userId)))continue;
            const membership=await query('SELECT role FROM mf_live_members WHERE live_id=$1 AND user_id=$2 AND left_at IS NULL',[liveId,userId]);
            if(!membership.rowCount)continue;
            if(membership.rows[0].role==='host'){
              await query("UPDATE mf_lives SET status='ended',ended_at=NOW() WHERE id=$1 AND host_user_id=$2 AND status='live'",[liveId,userId]);
              await query('UPDATE mf_live_members SET left_at=NOW() WHERE live_id=$1 AND left_at IS NULL',[liveId]);
              io.to(room).emit('live:ended',{liveId,reason:'host_disconnected'});
            }else{
              await query('UPDATE mf_live_members SET left_at=NOW() WHERE live_id=$1 AND user_id=$2 AND left_at IS NULL',[liveId,userId]);
              const participants=await query("SELECT m.user_id,m.role,m.joined_at,u.username,u.display_name FROM mf_live_members m JOIN mf_users u ON u.id=m.user_id WHERE m.live_id=$1 AND m.left_at IS NULL ORDER BY CASE m.role WHEN 'host' THEN 0 WHEN 'cohost' THEN 1 ELSE 2 END,m.joined_at",[liveId]);
              io.to(room).emit('live:participants',{liveId,action:'left',userId,participants:participants.rows});
            }
          }catch(e){ /* Uma falha transitória será reconciliada na próxima leitura da live. */ }
        }
      })();
    });
    socket.on('disconnect',()=>{
      const count=Math.max(0,(online.get(userId)||1)-1);
      if(count===0){online.delete(userId);query("SELECT CASE WHEN requester_id=$1 THEN addressee_id ELSE requester_id END AS id FROM mf_friendships WHERE status='accepted' AND (requester_id=$1 OR addressee_id=$1)",[userId]).then(f=>f.rows.forEach(x=>io.to(`user:${x.id}`).emit('presence:update',{userId,status:'offline'}))).catch(()=>{});}
      else online.set(userId,count);
    });
  });
  global.__MIRAFRIENDS_IO__=io;
  return io;
}
module.exports={attachRealtime};
