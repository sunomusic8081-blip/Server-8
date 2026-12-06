const path = require('node:path');

function loadConfig() {
  const databaseUrl = process.env.DATABASE_URL;
  const jwtSecret = process.env.JWT_SECRET;
  if (!databaseUrl || !/^postgres(ql)?:\/\//i.test(databaseUrl)) {
    throw new Error('DATABASE_URL ausente ou inválida. Configure a URL PostgreSQL do Neon no Render.');
  }
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET ausente ou fraca. Configure um segredo aleatório com pelo menos 32 caracteres.');
  }
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT inválida.');
  const rawCorsOrigins = [process.env.CORS_ORIGINS || '', process.env.FRONTEND_URL || ''].join(',');
  const corsOrigins = [...new Set(rawCorsOrigins.split(',').map(x => x.trim()).filter(Boolean).map(value => {
    try { return new URL(value).origin; } catch { return ''; }
  }).filter(Boolean))];
  const openAiKey = process.env.OPENAI_API_KEY || '';
  // MF_AI_* e KWAMI_AI_* podem ser configuradas separadamente; quando um
  // conjunto está vazio, ambos compartilham o outro conjunto ou OPENAI_*.
  const sharedAiEndpoint = process.env.MF_AI_ENDPOINT || process.env.KWAMI_AI_ENDPOINT || process.env.OPENAI_BASE_URL || (openAiKey ? 'https://api.openai.com/v1' : '');
  const sharedAiModel = process.env.MF_AI_MODEL || process.env.KWAMI_AI_MODEL || process.env.OPENAI_MODEL || '';
  const sharedAiToken = process.env.MF_AI_ACCESS_TOKEN || process.env.KWAMI_AI_ACCESS_TOKEN || openAiKey;
  const mfAiEndpoint = process.env.MF_AI_ENDPOINT || sharedAiEndpoint;
  const mfAiModel = process.env.MF_AI_MODEL || sharedAiModel;
  const mfAiAccessToken = process.env.MF_AI_ACCESS_TOKEN || sharedAiToken;
  return {
    nodeEnv: process.env.NODE_ENV || 'production',
    port,
    databaseUrl,
    jwtSecret,
    corsOrigins,
    frontendUrl: process.env.FRONTEND_URL || '',
    adminBootstrapToken: process.env.ADMIN_BOOTSTRAP_TOKEN || '',
    mfAiEndpoint,
    mfAiModel,
    mfAiAccessToken,
    kwamiAiEndpoint: process.env.KWAMI_AI_ENDPOINT || mfAiEndpoint,
    kwamiAiModel: process.env.KWAMI_AI_MODEL || mfAiModel,
    kwamiAiAccessToken: process.env.KWAMI_AI_ACCESS_TOKEN || mfAiAccessToken,
    mediaMaxBytes: Number.isFinite(Number(process.env.MEDIA_MAX_BYTES)) && Number(process.env.MEDIA_MAX_BYTES) > 0
      ? Math.min(50 * 1024 * 1024, Math.max(1024 * 1024, Number(process.env.MEDIA_MAX_BYTES)))
      : 10 * 1024 * 1024,
    uploadDirectory: path.resolve(process.env.UPLOAD_DIR || 'uploads')
  };
}
module.exports = { loadConfig };
