# MiraFriends API

Base: `/api`. JSON UTF-8, salvo envio multipart em `/media`. Rotas protegidas exigem `Authorization: Bearer <JWT>`.

## Saúde e autenticação

- `GET /health` — verifica servidor e PostgreSQL.
- `GET /api/health` — verifica banco.
- `POST /api/auth/register` — cria conta com nome de exibição, username e senha; nenhum e-mail é solicitado.
- `POST /api/auth/login` — login por username ou MiraCode e senha; e-mail não é aceito como identificador.
- `POST /api/auth/logout` — revoga a sessão atual.
- `POST /api/auth/password/change` — altera a senha mediante confirmação da senha atual e encerra as demais sessões.
- `GET /api/me`, `PATCH /api/me` — perfil autenticado.

## Conta e Miraculous

- `PUT /api/account/miraculous` — salva o Miraculous e o portador exibido.
- `PATCH /api/account/settings` — visibilidade e preferências.
- `POST /api/account/pause`, `POST /api/account/resume` — pausa e reativação.
- `DELETE /api/account` — exclusão com senha e confirmação do username.
- `GET /api/sentimonsters`, `POST /api/sentimonsters`, `DELETE /api/sentimonsters/:id` — perfis temporários vinculados ao portador do Pavão.

O header opcional `X-Mira-Profile-Id` seleciona um perfil sentimonstro controlado pela conta autenticada. O backend verifica o vínculo antes de aceitar qualquer escrita nesse perfil.

## Social e Stories

- `GET /api/social/feed?limit=&before=`
- `POST /api/social/posts`, `GET /api/social/posts/search?q=`
- `POST /api/social/posts/:id/like`, `GET /api/social/posts/:id/comments`, `POST /api/social/posts/:id/comments`, `POST /api/social/posts/:id/share`, `DELETE /api/social/posts/:id`
- `GET /api/social/users/search?q=`, `GET /api/social/users/:id`, `GET /api/social/users/:id/posts`
- `POST /api/social/friends/:id`, `GET /api/social/friends`, `PATCH /api/social/friends/:id`
- `POST /api/social/blocks/:id`, `POST /api/social/reports`, `GET /api/social/mentions`
- `GET /api/social/stories`, `POST /api/social/stories`
- `POST /api/social/stories/:id/view`, `POST /api/social/stories/:id/like`, `POST /api/social/stories/:id/replies`, `GET /api/social/stories/:id/insights` (autor)
- `GET /api/social/videos?limit=`
- `GET /api/social/notifications`, `POST /api/social/notifications/read`
- `POST /api/media` (multipart field `file`), `GET /api/media/:id`
- `PATCH /api/me` aceita `bannerMediaId` para trocar/restaurar o banner; o backend valida se a imagem pertence ao perfil autenticado.

## MiraDM e chamadas

- `GET /api/messaging/conversations`, `POST /api/messaging/conversations`
- `GET /api/messaging/conversations/:id/messages`
- `POST /api/messaging/conversations/:id/messages`, `POST /api/messaging/conversations/:id/read`
- `PATCH /api/messaging/conversations/:id` — nome de grupo.
- `POST /api/messaging/conversations/:id/members`, `DELETE /api/messaging/conversations/:id/members/:userId`
- `POST /api/calls` — inicia chamada individual de áudio ou vídeo.
- `POST /api/calls/:id/respond`, `POST /api/calls/:id/end`, `POST /api/calls/:id/ice-config` (somente participantes da chamada)

## Lives

- `GET /api/lives` — lista transmissões visíveis para a conta.
- `POST /api/lives` — cria live nos modos `camera`, `screen` ou `audio`, com visibilidade `friends` ou `public`.
- `GET /api/lives/:id`, `POST /api/lives/:id/join`, `POST /api/lives/:id/leave`, `POST /api/lives/:id/end`.
- `GET /api/lives/:id/messages`, `POST /api/lives/:id/messages` — comentários.
- `POST /api/lives/:id/reactions` — reações sem presentes virtuais.
- `POST /api/lives/:id/collab-requests`, `GET /api/lives/:id/collab-requests`, `POST /api/lives/:id/collab-requests/:requestId/respond` — colaboração e promoção a coanfitrião.
- `GET /api/lives/:id/ice-config` — configuração ICE/WebRTC do participante.

As rotas são protegidas por JWT. A sala Socket.IO só aceita participantes ativos; a sinalização WebRTC confirma que remetente e destinatário pertencem à mesma live. A migration `migration-005.sql` adiciona o banner e as tabelas das lives sem apagar dados. A transmissão é em tempo real; não há gravação automática/arquivo da live nesta versão.

## Sistemas especiais

- Multiverso: `GET/POST /api/universes`, `GET /api/universes/:id`, `POST /api/universes/:id/join`, `POST /api/universes/:id/characters`, `POST /api/universes/:id/invitations`.
- Teatro: `GET/POST /api/theater/stories`, `POST /api/theater/stories/:id/join`, `POST /api/theater/stories/:id/invitations`, `GET /api/theater-invitations`, `POST /api/theater-invitations/:id/respond`, `GET/POST /api/theater/stories/:id/chapters`.
- Kwamis: `GET /api/kwamis`, `GET /api/kwamis/:slug/bond` (afinidade e contagem persistentes), `POST /api/ai/kwamis/:slug/chat`, `GET /api/ai/kwamis/:slug/history`.
- Mirax: `POST /api/ai/mirax/chat`, `GET /api/ai/mirax/history`.
- Reino: `GET /api/kingdom/areas`, `POST /api/kingdom/areas/:slug/visit`.
- Clãs: `GET/POST /api/clans`, `POST /api/clans/:id/join`, `GET /api/clans/:id/members`, `PATCH /api/clans/:id`, `PATCH /api/clans/:id/members/:userId/role`, `DELETE /api/clans/:id/members/:userId`, `POST /api/clans/:id/invitations`, `GET /api/clan-invitations`, `POST /api/clan-invitations/:id/respond`.
- Multiverso também expõe `GET /api/universe-invitations` e `POST /api/universe-invitations/:id/respond`; a migração incremental `migration-002.sql` cria tabelas de convites e vínculo persistente dos Kwamis.
- Museu: `GET /api/museum/universes`.
- Legado: `GET /api/legacy`, `POST /api/legacy/transfers`, `POST /api/legacy/transfers/:id/respond`.
- Jogos: `GET/POST /api/games/progress`.

## MiraADM

- `POST /api/admin/bootstrap` — promoção inicial de uso único com `ADMIN_BOOTSTRAP_TOKEN`.
- `POST /api/admin/unlock` valida a senha ou inicia a configuração. Retorna `sessionToken`, que deve ser enviado em `X-Mira-Admin-Session` nas demais rotas MiraADM.
- `POST /api/admin/access-password` cria/altera a senha e retorna um passe administrativo renovado. O passe inicial `setup` só autoriza essa configuração e expira em 10 minutos; passes normais expiram em 2 horas.
- `GET /api/admin/dashboard`, `GET /api/admin/users?q=`, `GET /api/admin/posts`, `GET /api/admin/reports`, `GET /api/admin/badges`, `GET /api/admin/official-accounts`, `GET /api/admin/audit`.
- `POST /api/admin/users/:id/badges`, `DELETE /api/admin/users/:id/badges/:badgeId`.
- `POST /api/admin/users/:id/promote`, `POST /api/admin/users/:id/demote`.
- `POST /api/admin/users/:id/ban`, `POST /api/admin/users/:id/unban`.
- `POST /api/admin/badges`, `POST /api/admin/official-accounts`.
- `DELETE /api/admin/posts/:id`, `POST /api/admin/reports/:id/resolve`, `POST /api/admin/reports/:id/dismiss`.

## Socket.IO

Autenticação no handshake: `auth: { token }`.

Eventos cliente → servidor: `presence:join`, `conversation:join`, `typing:start`, `typing:stop`, `call:join`, `call:signal`, `live:enter`, `live:leave`, `live:signal`.

Eventos servidor → cliente: `presence:update`, `message:new`, `notification:new`, `typing:update`, `call:incoming`, `call:accepted`, `call:declined`, `call:ended`, `call:signal`, `live:ready`, `live:participants`, `live:message`, `live:reaction`, `live:collab-request`, `live:collab-approved`, `live:collab-response`, `live:signal`, `live:ended`, `server:error`.

O servidor verifica participação na conversa e pertencimento ao call antes de entrar em salas ou retransmitir sinalização.
