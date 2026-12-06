# MiraFriends SERVER

Backend independente Node.js + Express + PostgreSQL + Socket.IO. O banco configurado é o Neon existente via `DATABASE_URL`.

## Inicialização

1. Instale Node.js 20 ou superior.
2. Copie `.env.example` para `.env` e preencha os valores reais.
3. Execute `npm install`.
4. Execute `npm start`.
5. Verifique `GET /health`.

O servidor testa a conexão PostgreSQL, aplica a migração versionada `migration-001.sql` (somente tabelas `mf_*`, com `CREATE TABLE IF NOT EXISTS`) e encerra com erro claro caso a conexão não esteja disponível. Não usa host fictício `base` e não remove tabelas existentes.

## Render

Para um serviço Render Web Service:

- Runtime: Node
- Build Command: `npm install`
- Start Command: `npm start`
- Root Directory: diretório raiz deste projeto

**Não configure `npm run build` no backend.** Este é um servidor Node.js executado diretamente, portanto não possui etapa de compilação.

Configure no painel Environment todas as variáveis necessárias. `DATABASE_URL` deve ser a URL real copiada do Neon. `CORS_ORIGINS` deve conter a origem pública do frontend. `FRONTEND_URL` pode conter a origem principal e também serve como fallback para CORS quando `CORS_ORIGINS` não for informado.

## Neon e migrações

As migrações criam tabelas com prefixo `mf_` sem apagar tabelas ou registros existentes. Para compatibilidade, na inicialização o servidor verifica se a tabela `mf_users` já existe e acrescenta `miraculous_slug` caso essa coluna esteja ausente. A alteração usa `ADD COLUMN IF NOT EXISTS`; não substitui valores existentes. Ao aplicar migrações novas, o migrador adapta as colunas que referenciam `mf_users(id)` ao tipo real dessa chave (por exemplo, UUID em bancos antigos), evitando incompatibilidades de chave estrangeira. A tabela `mf_schema_migrations` registra as versões aplicadas. Mantenha um backup do Neon antes de mudanças futuras de esquema.

## Primeiro administrador e MiraADM

1. Crie uma conta humana pelo frontend.
2. No Render, configure `ADMIN_BOOTSTRAP_TOKEN` com um segredo aleatório forte.
3. Com a sessão dessa conta, envie `POST /api/admin/bootstrap` com `Authorization: Bearer TOKEN_DA_CONTA` e JSON `{ "token": "VALOR_DE_ADMIN_BOOTSTRAP_TOKEN" }`.
4. A conta autenticada passa a ser a primeira administradora. O token só funciona enquanto ainda não houver um administrador.
5. Na interface, toque sete vezes no título MiraFriends. A primeira abertura permite definir a senha da área. Nas próximas aberturas, informe a senha.

Após validar a senha, o servidor emite um passe administrativo assinado, com validade de duas horas, enviado no header `X-Mira-Admin-Session`. O passe é exigido nas demais rotas do MiraADM. O token de configuração inicial autoriza somente a criação da senha e expira em dez minutos. O botão secreto apenas abre a tela; não concede privilégios. A autorização também exige `is_admin` e uma sessão de conta autenticada.

## Contas sentimonstros

Somente uma conta humana cujo Miraculous selecionado seja o Pavão pode criar perfis sentimonstros. Eles ficam vinculados ao criador, não recebem senha, não podem fazer login de forma independente e podem ser excluídos pelo próprio criador. Isso evita que um portador do Pavão apague o perfil de outra pessoa sem vínculo de controle.

## Mídia

As imagens, vídeos e áudios enviados são armazenados como `BYTEA` no PostgreSQL e servidos por `/api/media/:id`. Esse modo mantém a persistência no Neon sem depender do disco efêmero do Render. Para produção em escala, considere migrar o binário para armazenamento de objetos e manter apenas metadados/URLs no PostgreSQL.

## IA

Mirax usa `MF_AI_ENDPOINT`, `MF_AI_MODEL`, `MF_AI_ACCESS_TOKEN`. Kwamis usam `KWAMI_AI_*`. Se apenas um dos conjuntos estiver preenchido, o outro compartilha esse provedor; `OPENAI_BASE_URL`, `OPENAI_MODEL` e `OPENAI_API_KEY` também são aceitos como aliases. O endpoint deve ser a URL base real de um provedor compatível com `POST /chat/completions`, ou a URL completa `/chat/completions`. O código não inventa endpoint, modelo nem chave. Sem um provedor completo, o endpoint retorna HTTP 503 e informa qual configuração falta.

## Lives e chamadas

A área Ao vivo oferece transmissão por câmera, compartilhamento de tela ou somente áudio, comentários, reações e colaboração por coanfitriões. Não há presentes virtuais. As salas validam participação por sessão autenticada e limpam membros desconectados; a migration 005 cria as tabelas de lives e o campo de banner de perfil. Esta versão transmite em tempo real, mas não grava automaticamente nem arquiva a live.

A sinalização WebRTC usa Socket.IO e o servidor fornece os servidores ICE configurados. STUN público está habilitado como padrão. Para redes com NAT restritivo, configure um servidor TURN real em `TURN_URLS`, `TURN_USERNAME` e `TURN_CREDENTIAL`. Câmera e microfone requerem HTTPS no frontend.


As migrações são incrementais: o servidor aplica os arquivos `migration-NNN.sql` ainda não registrados em `mf_schema_migrations`. Antes delas, o servidor verifica se um banco antigo já possui `mf_users` e acrescenta `miraculous_slug` caso esteja faltando. Essa etapa é aditiva e não apaga contas nem registros. A migração 004 também registra essa compatibilidade. A segunda migração cria convites persistentes para Multiverso, Teatro e Clãs, além dos vínculos persistentes dos Kwamis.

## Sistemas especiais — operações adicionais

- **Multiverso:** `PATCH /api/universes/:id` permite ao criador editar nome, descrição, história, visibilidade e regras; `DELETE /api/universes/:id/members/me` permite que participantes saiam sem remover a liderança do criador.
- **Teatro dos Milagres:** capítulos podem ser consultados individualmente, editados e excluídos por direção/roteiristas em `/api/theater/stories/:id/chapters/:chapterId`.
- **Reino dos Kwamis:** a migração `migration-003.sql` adiciona sete regiões novas e uma tabela de interações persistentes. Use `GET /api/kingdom/discoveries`, `POST /api/kingdom/areas/:slug/interactions` (`inspect`, `read`, `collect`, `talk`, `solve`) e `GET /api/kingdom/areas/:slug/interactions`.

As migrações 003 e 004 são aplicadas automaticamente na inicialização pelo migrador incremental. A migração 003 usa tabelas `mf_*` e `ON CONFLICT DO NOTHING`; a 004 apenas acrescenta a coluna ausente. Nenhuma delas apaga tabelas ou registros existentes.
